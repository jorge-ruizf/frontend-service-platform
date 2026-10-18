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
- **Architecture:** Modular Monolith (Spring Boot 3 / Package-by-feature under `modules/`).
- **Encapsulation:** No cross-module repository imports. All cross-domain operations go through dedicated Lookup Facades.
- **Database:** Neon PostgreSQL. Do NOT modify schema directly unless verified against live information_schema.

## 📡 Known API Limits (document, don't fake — HU-10/12/13/14)
These are backend gaps the frontend surfaces honestly instead of faking:
- **`POST /api/schedules/service/{id}` is a FULL REPLACE** (delete + insert) and is scoped
  per *service*, not per provider → HU-12 must model **multiple ranges per weekday**
  (`{ dia, rangos: [{inicio,fin}] }`) plus a service selector. A single window-per-day model
  silently destroys split shifts (service 6: Mon 08:00–12:00 **and** 14:00–18:00).
  `agenda.astro` disables "+ Schedule" until the week GET settles for the same reason.
- **No reservation-status endpoint.** `EstadoReserva` is `ACTIVA|CANCELADA|COMPLETADA`
  (no `CONFIRMADA`) and `ReservaController` only exposes POST + GET `/provider` → status is
  rendered **read-only**; no Confirm/Cancel buttons.
- **No service re-activation endpoint.** Only `PATCH /services/{id}/inactivate` exists → the
  toggle is one-way and inactive rows show a disabled "Activate" control.
- **No client-facing availability endpoint.** `GET /api/schedules/service/{id}` and
  `/api/blocks/provider` return **403** for `CLIENTE` → the HU-10 slot grid falls back to a
  default weekday window and is labelled *"Indicative only"* in the UI.
- **`Reserva.fechaInicio` is a `LocalTime`** — reservations carry **no date**, so booked
  times cannot be drawn on the calendar grid.
- **`POST /api/reservations` cannot be undone** (no delete/cancel) → the HU-10 E2E test
  leaves one permanent row per run.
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
- **Recursively inspect the generated screenshots** in `test-results/`
  (`onboarding-centered.png`, `select-open.png`, `perfil-centered.png`).
  If alignment is off, widths differ, or options are unreadable → adjust CSS/Tailwind
  and re-run until the output is flawless.
- Native dropdown popups cannot be screenshotted in headless Chromium. To verify option
  styling, temporarily set `select.size = 6` to force inline listbox rendering, then
  assert computed colors programmatically (see `tests/e2e/ui-visual.spec.ts`).
