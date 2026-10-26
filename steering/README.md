# Steering — Service Platform Frontend

These documents are the **permanent operating rules** for this repository. They
distil decisions that were expensive to learn (backend contract quirks, layout
regressions, test-data residue) so they do not have to be rediscovered.

## Read this before you touch anything

| If you are about to… | Read first |
| --- | --- |
| Add/change a page, component, service module, or API call | [`architecture.md`](./architecture.md) |
| Change layout, cards, forms, modals, selects, or colours | [`liquid-glass-ui.md`](./liquid-glass-ui.md) |
| Write or fix an E2E test, or claim a UI change is done | [`testing-protocol.md`](./testing-protocol.md) |
| Wait — is this even a frontend bug? | [Known API limits](#known-api-limits) below and in `AGENTS.md` |

`AGENTS.md` is the entry point; `steering/` holds the detail. When a document
here and a comment in the code disagree, **verify against the running backend**
(`http://localhost:8080/v3/api-docs`) and update whichever is wrong.

## Non-negotiable rules

1. **Frontend only.** The Spring Boot backend in
   `/home/lorito/Documentos/WorkSpace/service-platform` is an external,
   read-only API. Never edit Java, SQL, or the database to make the UI pass.
2. **The live contract wins.** `GET /v3/api-docs` is the source of truth for
   request/response shapes. If the UI needs a field the API does not return,
   surface the limitation — do not invent data.
3. **Do not fake server outcomes.** A local `localStorage` write is only
   acceptable when the network is unreachable (`ApiError.status === 0`). A real
   `400/401/403/500` must be shown to the user.
4. **Every visual change needs a screenshot.** `npm run build` passing is not
   evidence. See `testing-protocol.md`.
5. **Stay inside this worktree.** Do not modify `/service-platform`, and do not
   delete unrelated pre-existing changes (e.g. the tracked `PMO-W203_DS_ENG.pdf`
   deletion).

## Known API limits

Documented rather than papered over. See `AGENTS.md` for the full, current list.
Highlights:

- `POST /api/schedules/service/{id}` is a **full replace** scoped per service.
- No reservation status/cancel endpoint → statuses are read-only.
- No service **re-activation** endpoint → the toggle is one-way.
- `GET /api/availability?serviceId=&fecha=` **is** the client source of truth
  (authenticated for any role). Local slot math survives only as an offline
  fallback.
- `Reserva` carries a real `fecha` plus `fechaInicio` (a `LocalTime`), so the
  provider table shows date **and** time.
- `PUT /api/services/{id}` validates `idRecursos` against an **empty `Recursos`
  table** in the current DB → every edit is rejected with
  `400 "El recurso seleccionado no existe"`. The UI must show that message.
- `POST /api/reservations` cannot be undone → each E2E booking is permanent.

## Directory map

```
steering/                 ← you are here
src/pages/                ← route entry points; page scripts call src/services
src/components/           ← LiquidGlass, GlassSelect, GlassInput, GlassModal, Navbar
src/services/             ← API + storage layer (single place that talks to REST)
src/services/types/api.ts ← hand-maintained OpenAPI mirrors
src/utils/                ← date/time + validation helpers
tests/e2e/                ← Playwright specs per user story
tests/fixtures/           ← auth session seeding + slot discovery
```
