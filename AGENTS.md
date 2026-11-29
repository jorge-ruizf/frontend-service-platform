## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)


# Agent Guidelines & Context: Service Platform

> **Read [`steering/`](./steering/README.md) before changing architecture or UI.**
> - `steering/architecture.md` — layers, API contracts, offline-fallback policy
> - `steering/liquid-glass-ui.md` — layout/card/modal/select standards
> - `steering/testing-protocol.md` — build, Playwright, screenshot verification
>
> The documents below are the summary; `steering/` is the authoritative detail.

## 🎨 Frontend Design System & Architecture
- **Framework:** Astro (SSR + Islands) con Tailwind CSS.
- **Visual Style:** Glassmorphism UI.
  - Backdrop blur: `backdrop-blur-md` / `backdrop-blur-lg`.
  - Translucent backgrounds: `bg-white/10`, `bg-slate-900/40`, `border-white/20`.
  - Smooth gradients, subtle glow shadows, and modern card elevated feel.
- **State Management:** Reactive stores/signals where needed, state persistence with validated Auth JWT.

### 📐 Layout & Card Standard (MUST)
- Every form block and dashboard card lives in a **centered, max-width container**:
  `<main class="pt-28 px-6 pb-16 max-w-2xl mx-auto">` (use `max-w-3xl` for wider views).
  Never mix widths across a page — sibling cards must be **equal width**.
- `<LiquidGlass>` defaults to `autoSize={true}` → `inline-block; width: fit-content`,
  which **shrinks and left-aligns** the card inside a centered container.
  For page/form cards pass **`autoSize={false}`** (→ `display:block; width:100%`).
- Because `.content` is a `flex` container, the slotted wrapper must carry **`w-full`**
  (e.g. `<div class="p-8 w-full">`) or it shrink-wraps and floats centered inside the card.

### 🎛️ Accessible Select Styling (MUST)
- `:root { color-scheme: dark }` alone is **not enough**: on Chromium/Linux the native
  `<option>` popup is painted light by the OS while inheriting the `<select>`'s
  `text-white` → **white-on-white, unreadable**.
- Every `<select>` MUST render dark, high-contrast options. Global rule in
  `src/styles/global.css` enforces `background-color:#12132a; color:#ffffff` on
  `select option, select optgroup` — keep it, and never override it per-page.
- Covered selects: provider type, document type, city, role, category.
  If you add a new `<select>`, verify its options visually before finishing.

## ⚙️ Backend Principles
- **Architecture:** Modular Monolith (Spring Boot 4 / Package-by-feature under `modules/`).
- **Encapsulation:** No cross-module repository imports. All cross-domain operations go through dedicated Lookup Facades.
- **Database:** Neon PostgreSQL. Do NOT modify schema directly unless verified against live information_schema.

## 📡 Known API Limits (document, don't fake — HU-06/07/10/12/13/14)
These are backend gaps the frontend surfaces honestly instead of faking:
- **`POST /api/schedules/service/{id}` is a FULL REPLACE** (delete + insert) and is scoped
  per *service*, not per provider → HU-12 must model **multiple ranges per weekday**
  (`{ dia, rangos: [{inicio,fin}] }`) plus a service selector. A single window-per-day model
  silently destroys split shifts (service 6: Mon 08:00–12:00 **and** 14:00–18:00).
  `agenda.astro` disables "+ Schedule" until the week GET settles for the same reason.
- **Availability is live.** `GET /api/availability?serviceId=&fecha=` is authenticated for
  every role and returns `LIBRE|OCUPADA|BLOQUEADA` slots. The booking panel renders that
  response; local slot math survives **only** as an offline fallback when
  `ApiError.status === 0`. Do not reintroduce the old "Indicative only" copy.
- **Slots are rendered 1:1 from the backend.** The API is the single source of truth for
  both the range and the state: service 6 (`duracion=300`) returns one `09:00–14:00` slot,
  and the panel shows exactly one chip labelled `09:00 – 14:00`. Never subdivide, merge or
  re-time server slots on the client. The only UI-derived state is `PASADO`, applied to a
  `LIBRE` slot whose start already passed today — its range is unchanged. Clients cannot
  read the schedule (`GET /api/schedules/service/{id}` → 403) or blocks
  (`GET /api/blocks/provider` is provider-only), so nothing else can be derived. If a
  shift is shorter than the service duration, the API returns `slots: []` → show
  “No bookable times for this service on this date.” Do not invent ranges.
- **`POST /api/reservations` has no duration field.** `ReservaMapper` stores
  `duracionAcordada = servicio.getDuracion()`, which matches the range the backend
  emitted, so the selected chip and the stored reservation agree. No duration warning is
  rendered; do not reintroduce 30-minute-session copy.
- **Reservation lifecycle exists (Sprint 3).** `EstadoReserva` is
  `ACTIVA|CONFIRMADA|EN_PROCESO|COMPLETADA|CANCELADA|NO_ASISTIO`. New bookings are created
  `ACTIVA`. The UI calls `PATCH /api/reservations/{id}/status` (provider, HU-18),
  `/cancel` (client within 24 h / provider before start, HU-19) and `/reschedule`
  (client or provider, only ACTIVA/CONFIRMADA, HU-17). Buttons are only *offered* from
  `utils/reservationStates.ts`; the backend stays the authority and its 4xx message
  (`error`) is shown as-is.
- **Reservations carry a date.** `POST /api/reservations` requires
  `{ idServicio, fecha:"YYYY-MM-DD", fechaInicio }`. `GET /api/reservations/mine` (HU-16)
  serves both roles and returns `{ mensaje, content[], number, size, totalElements,
  totalPages }` with `pendiente` and `contacto` per row. It does NOT return `idServicio`,
  so the reschedule modal uses plain date/time inputs instead of the slot picker.
- **Notifications are read-only.** `GET /api/notifications` (HU-15/HU-17) lists
  `NUEVA_RESERVA`, `RESERVA_CONFIRMADA`, `RESERVA_REPROGRAMADA`. There is no "mark as read"
  endpoint, so `leida` is always `false` and no unread badge is rendered.
- **Error contract is additive (Sprint 3).** Besides `error`/`fields`/`message`, errors carry
  `errorCode` and `traceId`. `ApiError` keeps them; 5xx messages append `(ref: <traceId>)`.
  Never send custom request headers (CORS only allows `Authorization`, `Content-Type`,
  `Accept`) and do not read `X-Trace-Id` (it is not exposed to browsers).
- **No service re-activation endpoint.** Only `PATCH /services/{id}/inactivate` exists → the
  toggle is one-way and inactive rows show a disabled "Activate" control.
- **`PUT /api/services/{id}` is a full replace** requiring
  `nombre, descripcion, categoria, duracion, precio, idRecursos`. Since HU-20 `idRecursos`
  must be an active resource of the provider: the create form lists `GET /api/resources/mine`
  and can create one with `POST /api/resources` (duplicate name → 409). Writing a service
  that is not yours answers **403**. Capacity per time slot (`aforo`, HU-21, default 1) is
  changed with `PATCH /api/services/{id}/aforo` (400 if < 1, 409 if lower than the bookings
  already accepted).
- **HU-06 deactivation is irreversible.** `PATCH /api/users/me/inactivate` has no
  reactivation and no delete-user endpoint. It returns 400 while the account has active
  reservations. Tests must use disposable timestamped accounts, never the shared `TEST_*` ones.
- **HU-07 categories cannot be deleted** and `GET /api/categories` requires auth → the public
  catalog derives filter options from `GET /api/services`.
- Frontmatter consts are **not visible** to a client `<script>`; referencing one throws a
  runtime `ReferenceError` while `npm run build` still passes green.

## 🧪 Testing & Verification Protocol
1. Before committing frontend work, run local build (`npm run build`).
2. Capture screenshot using Playwright to inspect Glassmorphism contrast and alignment.
3. Validate API responses against backend Swagger endpoints before mocking.

### ✅ Visual Verification Protocol (MUST — no exceptions)
- **Every UI layout or styling change MUST be visually validated with a Playwright
  screenshot before the task is considered complete.** A passing build is NOT
  sufficient evidence.
- Run `npm run test:e2e` (specs in `tests/e2e/`, auth fixtures in
  `tests/fixtures/auth.ts` using `TEST_PROVIDER_*` / `TEST_CLIENT_*`).
- **Recursively inspect every generated screenshot** in `test-results/`
  (`find test-results -name '*.png' | sort`), not only the new one. If alignment
  is off, widths differ, a modal is not centered, or options are unreadable →
  adjust CSS/Tailwind and re-run until the output is flawless.
- Capture through `tests/fixtures/screenshots.ts` (`shoot` / `shootElement`), which
  hides `astro-dev-toolbar` and the fixed `nav` (the LiquidGlass backdrop ghosts the
  navbar into tall cards) and waits for the compositor to settle. Use `shootElement`
  for tall cards — `fullPage` stitching repeats the fixed Navbar mid-image.
- **Playwright wipes `test-results/` at the start of every run.** Run the whole suite
  (or all screenshot-producing specs together) before inspecting, otherwise earlier
  PNGs are gone.
- Native dropdown popups cannot be screenshotted in headless Chromium. To verify option
  styling, temporarily set `select.size = 6` to force inline listbox rendering, then
  assert computed colors programmatically (see `tests/e2e/ui-visual.spec.ts`).