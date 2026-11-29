# Architecture

Astro (static output) + vanilla page scripts + Tailwind v4. There is no React /
Vue runtime: interactivity lives in `<script>` blocks inside each `.astro` page.

## Layers

```
┌──────────────────────────────────────────────────────────────┐
│ src/pages/*.astro        Route + markup + <script> UI logic  │
│   index.astro            public catalog + booking panel      │
│   login / register       auth forms                          │
│   dashboard/onboarding   HU-02 provider gate                 │
│   dashboard/perfil       HU-05 profile, HU-06 deactivation   │
│   dashboard/servicios    HU-07 categories, HU-10 edit        │
│   dashboard/agenda       HU-12 schedule, HU-13 blocks, HU-18 │
│   dashboard/reservas     HU-16 list, HU-17 reschedule, HU-19 │
│   dashboard/notificaciones  HU-15/HU-17 notices              │
└───────────────┬──────────────────────────────────────────────┘
                │ imports
┌───────────────▼──────────────────────────────────────────────┐
│ src/services/*.ts        The ONLY place that talks to REST    │
│   api.ts                 apiFetch + ApiError + apiErrorMessage│
│   auth.ts user.ts        login / register / me / inactivate   │
│   profile.ts             hydration + onboarding + deactivation│
│   services.ts            catalog + provider CRUD              │
│   categories.ts          GET/POST /api/categories             │
│   schedules.ts           GET/POST /api/schedules/service/{id} │
│   blocks.ts              /api/blocks/provider + /api/blocks/{id}│
│   reservations.ts        create, mine, cancel, reschedule, status│
│   notifications.ts       GET /api/notifications               │
│   resources.ts           /api/resources (HU-20)               │
│   availability.ts        GET /api/availability + offline math │
│   storage.ts             typed localStorage + session helpers │
│   types/api.ts           hand-maintained OpenAPI mirrors      │
└───────────────┬──────────────────────────────────────────────┘
                │ fetch
        Spring Boot API (localhost:8080) — read-only to us
```

**Rule:** page scripts may import services, never call `fetch` directly. All
auth headers, error parsing and JSON handling live in `apiFetch`.

## `apiFetch` contract

```ts
apiFetch<T>(path, { method, body, token }) → Promise<T>
```

- Adds `Content-Type: application/json` and `Authorization: Bearer <jwt>`.
- Network failure → `ApiError(message, 0)`. This is the **only** status that
  authorises an offline fallback.
- Non-2xx → parses `{ error, fields, errorCode, traceId }` into `ApiError`.
- 60 s timeout (Render free tier wakes up slowly) → `ApiError(…, 0)`.
- `204` → `undefined`.
- `apiErrorMessage(err, fallback)` prefers the first validation field message,
  then `err.message`, then the fallback. Use it in every `catch` that renders
  an error box.

## Auth + session

- `POST /api/auth/login` returns `{ jwt, idUsuario, nombre, correo, rol }`.
- `login.astro` stores `localStorage.jwt` and `localStorage.user`
  (`{ id, nombre, correo, rol }`). Keys are legacy literals — do not rename.
- `storage.ts` exposes `currentUser()`, `currentToken()`, `isProvider()`,
  `isClient()`, `isLoggedIn()`, `clearSession()`.
- Role strings appear both as `"CLIENTE"` and `"Cliente"` (and
  `"PROVEEDOR"` / `"Proveedor de Servicios"`); the helpers accept both.
- The session cache is intentionally sparse. Pages that need server truth call
  `hydrateProviderProfile()` / `getMe()` before gating on profile fields.

## Offline-fallback policy (strict)

| Source | Live behaviour | Fallback allowed? |
| --- | --- | --- |
| `GET /api/availability` | authoritative `LIBRE/OCUPADA/BLOQUEADA` | only `status === 0` |
| `GET /api/services` | catalog | local additions on `status === 0` |
| `GET /api/categories` | authenticated list | cached list on `status === 0` |
| `GET /api/reservations/provider` | provider table | local mirror on `status === 0` |
| `PUT /api/services/{id}` | full replace | local mutation on `status === 0` |
| `PATCH /api/users/me/inactivate` | irreversible | **never** fake success |

A real `401/403/400/500` must reach the user. `ApiError.status !== 0` is the
test for "show the error".

## Per-domain contracts worth memorising

### Availability (HU-14)

```
GET /api/availability?serviceId={id}&fecha=YYYY-MM-DD   (auth: any role)
→ { fecha, idServicio, duracionMinutos,
    slots: [{ horaInicio:"HH:mm:ss", horaFin:"HH:mm:ss",
              estado:"LIBRE"|"OCUPADA"|"BLOQUEADA" }] }
```

- Unauthenticated → `401`; missing `serviceId` or `fecha` → `400`.
- `availability.ts` maps server states to UI states:
  `LIBRE→DISPONIBLE`, `OCUPADA→RESERVADO`, `BLOQUEADA→BLOQUEADO`.
- **Slots are rendered 1:1.** The API is the single source of truth for both
  the range and the state: a `09:00–14:00` slot for a `duracion=300` service is
  shown as exactly one chip labelled `09:00 – 14:00`. Never subdivide, merge or
  re-time server slots on the client. `getAvailability()` only normalizes
  `HH:mm:ss → HH:mm`, keeps the API order and maps the state.
- The `isPastSlot()` guard disables a `LIBRE` slot whose start already passed
  today (`PASADO`) without changing its range. It never splits a slot.
- Clients cannot read the schedule (`GET /api/schedules/service/{id}` → `403`)
  or blocks (`GET /api/blocks/provider` → provider-only). If a shift is shorter
  than the service duration, the API returns `slots: []` and the honest empty
  state is shown — do not invent ranges.
- The booking panel uses a monotonic `slotRequestId` so a slow response for a
  previous date/service cannot overwrite the current grid.

### Reservations (HU-10 / HU-14 / HU-15..HU-19)

```
POST  /api/reservations              { idServicio, fecha:"YYYY-MM-DD", fechaInicio:"HH:mm" }   (CLIENTE) → 201, estado ACTIVA
GET   /api/reservations/mine?page=&size=      (CLIENTE or PROVEEDOR) → { mensaje, content[], ... }
GET   /api/reservations/provider?page=&size=  (PROVEEDOR)
PATCH /api/reservations/{id}/cancel           (CLIENTE >= 24 h before / PROVEEDOR before start)
PATCH /api/reservations/{id}/reschedule       { fecha, fechaInicio }  (CLIENTE or PROVEEDOR, ACTIVA|CONFIRMADA)
PATCH /api/reservations/{id}/status           { estado: CONFIRMADA|EN_PROCESO|COMPLETADA|NO_ASISTIO }  (PROVEEDOR)
```

- States: `ACTIVA, CONFIRMADA, EN_PROCESO, COMPLETADA, CANCELADA, NO_ASISTIO`.
- HU-18 transitions: `ACTIVA → CONFIRMADA|EN_PROCESO|COMPLETADA|NO_ASISTIO`,
  `CONFIRMADA → EN_PROCESO|COMPLETADA|NO_ASISTIO`, `EN_PROCESO → COMPLETADA`.
  Final states cannot change; cancellation only through `/cancel`.
- Typical answers: `409` (slot busy/blocked/past, state not allowed, outside the cancellation
  window), `403` (not your reservation), `404` (does not exist), `400` (invalid state/format).
- `fecha` is required on create; the response carries `fecha` + `fechaInicio` (Bogotá time),
  `valorAcordado` and `duracionAcordada`, which are kept when rescheduling.
- `/mine` rows have `pendiente` and `contacto` (the other party), but no `idServicio`.

### Notifications (HU-15 / HU-17)

```
GET /api/notifications?page=&size=   (any authenticated role, newest first, size <= 50)
→ { content: [{ id, tipo, mensaje, fecha, leida }], ... }
```

- `tipo`: `NUEVA_RESERVA`, `RESERVA_CONFIRMADA`, `RESERVA_REPROGRAMADA`.
- No mark-as-read endpoint → `leida` stays `false`.

### Resources and capacity (HU-20 / HU-21)

```
GET   /api/resources/mine              (PROVEEDOR) active + inactive
POST  /api/resources                   { nombre }   → 201; duplicate → 409
PATCH /api/resources/{id}/inactivate   → 409 if future bookings use it
PATCH /api/services/{id}/aforo         { aforo }    (PROVEEDOR owner)
```

### Schedules (HU-12)

```
GET  /api/schedules/service/{serviceId}
POST /api/schedules/service/{serviceId}   ← FULL REPLACE, per service
```

- The model is `[{ dia, rangos:[{inicio,fin}] }]` so split shifts survive.
- Editing before the `GET` settles would submit an almost-empty week and wipe
  shifts; `agenda.astro` keeps "+ Schedule" and Save disabled until the read
  finishes.

### Blocks (HU-13)

```
GET    /api/blocks/provider
POST   /api/blocks/provider
DELETE /api/blocks/{id}
```

- Past dates are rejected on create and never returned by `GET`.
- A block cannot be "moved" by recreating it on a past date.

### Services (HU-10)

```
GET  /api/services?providerId=&category=&page=&size=
POST /api/services        { nombre, descripcion, categoria, duracion, precio, idRecursos }
PUT  /api/services/{id}   ← same full body, provider-owned only
PATCH /api/services/{id}/inactivate
```

- `updateMyService` merges the cached record into the full body before sending.
- In the current database the `Recursos` table is empty while every service
  references resource 1 → all `PUT`s answer
  `400 "El recurso seleccionado no existe"`. Show it; do not fake success.
- There is **no re-activation** endpoint, so inactive rows keep a disabled
  "Activate" control.

### Categories (HU-07)

```
GET  /api/categories   (authenticated)
POST /api/categories   { nombre }   (duplicate → 400 "ya existe")
```

- Public catalog filters cannot call the authenticated list; derive public
  filter options from `GET /api/services`.
- Categories cannot be deleted. `createCategory` only falls back to
  `localStorage` on `status === 0`.

### Users (HU-02 / HU-05 / HU-06)

```
GET   /api/users/me
PUT   /api/users/me
PATCH /api/users/me/provider-onboarding
PATCH /api/users/me/inactivate   { confirmar: true }
```

- Deactivation is irreversible: there is no reactivation and no delete-user.
- With active reservations the API returns `400` mentioning "reservas activas";
  the modal shows that message.
- On success the JWT stops working; the page clears the session and redirects.

## Local storage (offline mirror only)

Keys live in `storage.ts` (`STORAGE_KEYS`). `localStorage` is a **cache and
offline fallback**, never the source of truth. `upsertLocal(service, dirty)`
marks unsynced records and clears the dirty flag after server confirmation.

Legacy vs live modules — do not confuse them:

| File | Purpose |
| --- | --- |
| `schedule.ts` | older local weekly schedule + block math, used only by the offline availability fallback |
| `schedules.ts` | live per-service schedule API used by `agenda.astro` |
| `blocks.ts` | live provider blocks API |

## Adding a new page / API call — checklist

1. Read the endpoint in `GET /v3/api-docs`; mirror new schemas in
   `types/api.ts`.
2. Put the call in the matching `src/services/*.ts` module (create one if the
   domain is new) using `apiFetch`.
3. Surface `4xx/5xx` with `apiErrorMessage`; fall back only on `status === 0`.
4. Gate the page on `currentToken()` + role, and hydrate server truth before
   trusting cached profile fields.
5. Add/extend a Playwright spec and screenshot; run
   `npm run build && npx playwright test`.
6. If the endpoint cannot do what the UI needs, document the gap in
   `AGENTS.md` "Known API Limits" and render the honest state.