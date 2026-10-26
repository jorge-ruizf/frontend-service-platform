# Testing & Verification Protocol

**No UI change is complete without a screenshot.** A green `npm run build`
proves the code compiles; it proves nothing about layout, contrast, or whether
the API is called correctly.

## 1. Prerequisites

- Backend running at `http://localhost:8080` (Spring Boot). Verify:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/v3/api-docs
  # → 200
  ```
- `.env.test` with the four required keys (see `.env.test.example`):
  `TEST_CLIENT_EMAIL`, `TEST_CLIENT_PASSWORD`, `TEST_PROVIDER_EMAIL`,
  `TEST_PROVIDER_PASSWORD`. Playwright loads `.env` then `.env.test` in
  `playwright.config.ts`; never hardcode credentials in specs.
- Node ≥ 22.12.

## 2. Commands

```bash
npm run build            # static build (must stay green)
npx playwright test      # full suite, serialized (1 worker)
npx playwright test tests/e2e/ui-visual.spec.ts          # visual only
npx playwright test tests/e2e/contract.spec.ts           # API contract only
npx playwright test --ui                                 # interactive
npx playwright show-report
```

The suite is **serialized on one worker** on purpose: specs mutate the same
shared dev accounts and verify writes against the real backend.

Playwright starts the Astro dev server itself (`webServer`). Under an agent
runner Astro auto-daemonizes `astro dev`, which makes Playwright report
`Process from config.webServer exited early`. `playwright.config.ts` sets
`ASTRO_DEV_BACKGROUND=1` to keep it in the foreground. Do not remove it.

If a stale background server exists:

```bash
npx astro dev status
npx astro dev stop
```

## 3. Contract-first workflow (MUST)

Before wiring or changing an API call:

1. Read the live spec: `curl -s http://localhost:8080/v3/api-docs` (or Swagger
   UI at `/swagger-ui/index.html`).
2. Confirm path, method, required fields, enums and status codes.
3. Mirror the schema in `src/services/types/api.ts`.
4. Only then implement, and assert the payload in a test
   (`waitForRequest` + `postDataJSON()`).

`tests/e2e/contract.spec.ts` is the guard: it asserts the published paths and
the critical schemas (`ReservaRequest`, `AvailabilitySlotResponse`,
`ServiceRequest`, `InactivarCuentaRequest`). Run it first when the backend
changes.

## 4. Fixtures

### Authentication (`tests/fixtures/auth.ts`)

Provides `providerPage`, `clientPage`, and `loginViaApi(request, account)`.
It POSTs to the real `/api/auth/login` and seeds `localStorage.jwt` +
`localStorage.user` via `addInitScript`, so the session exists before any page
script runs. Accounts come from `TEST_*` env vars.

### Free slots (`tests/fixtures/slots.ts`)

`findFreeSlot(request, jwt, serviceId)` scans up to 180 days for a `LIBRE` slot.
`POST /api/reservations` is irreversible, so a fixed date would make the suite
pass only once. Always `test.skip(!slot, …)` when none is available.

The fixture returns the **server slot** start. The UI renders that slot 1:1 as
one chip labelled `horaInicio – horaFin`, so booking tests can target the start
directly. For deterministic multi-slot/state mapping, mock `/api/availability`
instead (see `hu14-sessions.spec.ts`).

## 5. Screenshot protocol

Automated specs write PNGs to `test-results/`:

| File | Spec | What it proves |
| --- | --- | --- |
| `onboarding-centered.png` | `ui-visual` | card centered, full container width |
| `perfil-centered.png` | `ui-visual` | sibling cards equal width/edge, headings aligned, selects readable |
| `select-open.png` | `ui-visual` | forced listbox shows dark options |
| `calendar-grid.png` | `ui-visual` | 7 equal columns |
| `catalog-client-cards.png` | `ui-visual` | client cards equal width/height with Book buttons |
| `booking-availability.png` | `ui-visual` | live slots in a centered glass card |
| `hu14-server-slots.png` | `hu14-sessions` | server slots rendered 1:1 with real ranges, split-shift gap excluded |
| `hu05-perfil.png` | `hu05-hu09` | profile cards after a persisted update |
| `hu06-catalog.png`, `hu06-detail.png` | `hu05-hu09` | public catalog + service detail panel |
| `hu06-select-dropdown.png` | `hu05-hu09` | catalog filter options readable |
| `hu14-availability.png` | `hu14-availability` | API-backed slot grid / empty state |
| `hu14-reservations.png` | `hu10-hu14` | provider table has real Date column |
| `hu13-block-overlay-fixed.png` | `hu10-hu14` | diagonal stripes over a partial block |
| `hu13-block-full-day-current-week.png` | `hu10-hu14` | full-day block shades the whole column |
| `hu10-edit-service-modal.png` | `hu10-edit-service` | edit modal + error surfacing |
| `hu07-category-modal.png` | `hu07-categories` | category modal |
| `hu06-deactivation-modal.png` | `hu06-inactivation` | deactivation preflight |
| `hu12-calendar.png`, `hu13-blocks.png` | `hu10-hu14` | schedule / block states |
| `hu12-range-removed.png` | `hu10-hu14` | clicked schedule range removed, other rows preserved |
| `screenshots/provider-onboarding.png` | `onboarding` | onboarding gate card |

Rules:

- **Recursively inspect every PNG**, not just the new one:
  `find test-results -name '*.png' | sort`.
- Capture through `tests/fixtures/screenshots.ts`, never raw
  `page.screenshot()`:
  - `shoot(page, path, fullPage = true)` — hides `astro-dev-toolbar` and
    `nav.fixed`, waits for hydration (`networkidle`), captures the viewport/page.
  - `shootElement(page, selector, path)` — same preparation, then scrolls to the
    top, grows the viewport if the element is taller than it, and clips the page
    to the element box with 16 px of surrounding padding. The padding keeps the
    card border visible instead of touching the image edge. The original
    viewport is restored afterwards.
  - `shootElement` waits until the element's box stops changing, so a banner
    that appears after hydration cannot shift the card out of the crop. Never
    call `page.screenshot()` directly.
- The fixed Navbar is hidden because the LiquidGlass backdrop samples it and
  ghosts it into tall cards. It is not part of the card under review.
- **Playwright wipes `test-results/` at the start of every run.** Run the whole
  suite (or all screenshot-producing specs together) before inspecting, or the
  PNGs from earlier runs disappear.
- Verify, in the image: centering, equal widths, no clipping, readable muted
  text, dark selects, correct empty/error states.
- Native `<option>` popups are not screenshot-able headless. Set
  `select.size = 6` to force inline listbox rendering and assert computed
  colours:
  - background `rgb(18, 19, 42)`
  - text `rgb(255, 255, 255)`

## 6. Spec map

| Spec | Covers |
| --- | --- |
| `contract.spec.ts` | published paths + critical schemas |
| `hu05-hu09.spec.ts` | profile read/update (HU-05), public catalog (HU-09) |
| `hu06-inactivation.spec.ts` | account deactivation (HU-06) |
| `hu07-categories.spec.ts` | category list/create/duplicate (HU-07) |
| `hu10-edit-service.spec.ts` | service edit full-replace payload + rejection |
| `hu10-hu14.spec.ts` | booking (HU-10), schedule (HU-12), blocks (HU-13), provider reservations + inactivation (HU-14) |
| `hu14-availability.spec.ts` | `/api/availability` contract + booking panel rendering |
| `hu14-sessions.spec.ts` | 1:1 server-slot mapping with real ranges and states (mocked availability) |
| `onboarding.spec.ts` | provider onboarding gate (HU-02) |
| `ui-visual.spec.ts` | layout / select contrast / calendar / booking screenshots |

## 7. Irreversible test data (do not "clean up" by hacking the DB)

The backend exposes no endpoints to undo these, and tests must not delete rows
directly:

- **One reservation per booking test.** `POST /api/reservations` has no
  cancel/delete. Slots are consumed permanently.
- **One inactive client per deactivation success run.**
  `PATCH /api/users/me/inactivate` is irreversible and there is no
  reactivation. Always use a **disposable timestamped account** — never the
  shared `TEST_CLIENT_*` / `TEST_PROVIDER_*` users.
- **One active client + one permanent reservation per blocked-deactivation
  run.**
- **One category per HU-07 run.** Categories cannot be deleted.

Write tests so failures do not cascade: discover a free slot first, use
`test.skip` when none exists, and assert graceful server rejection where the
current data cannot satisfy the contract (e.g. empty `Recursos` table making
every `PUT /api/services/{id}` return 400).

## 8. Reporting a result

When you say "done", include:

1. `npm run build` result.
2. `npx playwright test` result (counts, skips, any tolerated failure).
3. Which screenshots you inspected and what you changed based on them.
4. Any backend limitation still visible in the UI.
5. Any irreversible data the run created.
