# Liquid-Glass UI Rules

The visual language is glassmorphism on a dark gradient. Layout regressions here
are easy to introduce and hard to notice without a screenshot, so these rules
are mandatory.

## Visual tokens

| Purpose | Utility |
| --- | --- |
| Blur | `backdrop-blur-md` / `backdrop-blur-lg` |
| Translucent surface | `bg-white/5`, `bg-white/10`, `bg-slate-900/40`, `bg-slate-900/55` |
| Border | `border border-white/10` … `border-white/20` |
| Primary button | `bg-white text-black font-medium rounded-full hover:bg-white/90` |
| Ghost button | `bg-white/10 text-white/80 hover:bg-white/20 rounded-full` |
| Input | `bg-white/5 border-white/10 text-white placeholder-white/30 rounded-lg` |
| Muted text | `text-white/50`, `text-white/60`; avoid dropping below `text-white/35` for body copy |

Every page sits on the fixed `.bg-wave` gradient + `.bg-geo-overlay`
(`pointer-events:none`, `z-index:0`). Content must stay above it.

## Layout & card standard (MUST)

1. Use **one** centered, max-width container per page:
   ```html
   <main class="pt-28 px-6 pb-16 max-w-2xl mx-auto">
   ```
   Use `max-w-3xl` for medium views and `max-w-4xl` / `max-w-7xl` only for
   catalogue/table views. `pt-28` clears the fixed Navbar.
2. **Sibling cards must be equal width.** Never mix `max-w-*` on the same page.
3. Page/form cards use `<LiquidGlass autoSize={false}>` → `display:block;
   width:100%`. The default `autoSize={true}` produces `inline-block;
   width:fit-content`, which shrinks and left-aligns the card.
4. The slotted wrapper needs **`w-full`** because `.content` is a flex
   container:
   ```html
   <LiquidGlass autoSize={false} ...>
     <div class="p-8 w-full">…</div>
   </LiquidGlass>
   ```
5. Multi-line body copy inside a glass card should be `text-left`; the card's
   default centered text looks ragged for descriptions.

### Text truncation (Chromium gotcha)

Never put `line-clamp-*` and `flex-1` on the same element. A flex item that is
stretched by `flex-1` ignores the clamp box: Chromium paints the ellipsis at the
end of the allowed line **and** keeps painting the following lines, so a 2-line
clamp shows three lines with a stray `…` in the middle. Keep the clamp on a
non-stretched element and let the card footer (`mt-auto`) absorb the remaining
height (see the catalog cards in `src/pages/index.astro`).

### Catalog card grid (MUST)

Cards are rendered at runtime as raw `<liquid-glass>` elements, so the Astro
component's props are not available. Equal width/height needs all three layers:

```html
<!-- 1. grid: every row gets the same height -->
<div id="services-grid"
     class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch auto-rows-fr">

  <!-- 2. host: flex lets the shadow .glass-box stretch to the grid cell -->
  <liquid-glass ... style="height:100%;display:flex">
    <!-- 3. content: fill the glass surface; footer stays pinned -->
    <div class="detail-target w-full h-full min-h-[210px] p-5 flex flex-col ...">
      <div class="flex flex-col flex-1 min-w-0 mb-3">…</div>
      <div class="pt-3 border-t border-white/10 mt-auto">…</div>
    </div>
  </liquid-glass>
</div>
```

- `auto-rows-fr` makes rows equal even when descriptions wrap differently.
- `display:flex` on the host is what makes the shadow `.glass-box` fill the
  cell; the host alone stretching is not enough.
- The client-only **Book Service** button lives in the `mt-auto` footer. Do not
  rely on `min-h-*` alone: without the flex fill, cards with the button end at a
  different height than cards without it.
- If a future LiquidGlass change removes the flex-fill behaviour, add
  `height:100%` to `.glass-box` in the fixed-size branch of
  `public/scripts/liquid-glass.js` (safe for auto-height hosts).

### Modals

`GlassModal` owns the overlay. It must be `flex items-center justify-center`
and its `LiquidGlass` must be `autoSize={false}` with a `w-full` inner wrapper,
otherwise the dialog pins to the top-left. If you add a bespoke overlay instead
of `GlassModal`, replicate all three properties:

```html
<div class="hidden fixed inset-0 z-[60] flex items-center justify-center p-4">
  <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" data-modal-close></div>
  <div class="relative w-full max-w-md max-h-[90vh] overflow-y-auto">
    <LiquidGlass autoSize={false} …>
      <div class="p-6 sm:p-8 w-full">…</div>
    </LiquidGlass>
  </div>
</div>
```

Use `z-[60]` or higher for overlays/drawers so they clear the Navbar (`z-50`).

## Accessible `<select>` styling (MUST)

`:root { color-scheme: dark }` is **not enough**: on Chromium/Linux the native
`<option>` popup is painted light by the OS while inheriting the select's white
text → white-on-white.

- The global rule in `src/styles/global.css` forces
  `background-color:#12132a; color:#ffffff` on `select option, select optgroup`.
- Keep that rule. Never override option colours per page.
- Prefer `GlassSelect` (it also hard-codes the dark palette per component).
- If you add a raw `<select>`, verify its options visually before finishing.
- Covered selects today: provider type, document type, city, role, category.
- Native popups cannot be screenshotted headless. To verify: temporarily set
  `select.size = 6` and assert computed `backgroundColor` / `color`
  (see `tests/e2e/ui-visual.spec.ts`).

Expected values: `rgb(18, 19, 42)` background, `rgb(255, 255, 255)` text.

## Forms & feedback

- Every submit flow has three slots: an error box, a success box, and
  per-field invalid styling. Use the shared helpers in
  `src/utils/validation.ts` — `showFormError`, `clearFormError`,
  `showFormSuccess`, `clearFormSuccess`, `markField`, `focusFirstError`.
- Render server errors verbatim through `apiErrorMessage(err, fallback)` —
  including 400 validation messages.
- Disable the submit button while a request is in flight and restore its label
  in `finally`.
- Success copy must distinguish real success from offline cache:
  `"Service updated."` vs `"Service updated locally (API offline)."`.

## Calendar specifics

- Seven equal glass columns: `.cal-column` inside
  `grid grid-cols-7 gap-1`. Do not let one column grow (`minmax(0,1fr)`).
- A full-day block is drawn as an overlay with diagonal stripes over the whole
  column; a partial block covers only its time band.
- Booked times are **not** drawn as calendar cells — reservations appear in the
  Reservations tab with their real date + time. Do not claim otherwise in copy.

## Visual checklist before you call it done

- [ ] Card centered within ±2px of the container midpoint.
- [ ] Sibling cards share width and left edge.
- [ ] Slotted content wrapper has `w-full`; no floating/shrink-wrapped card.
- [ ] Modal opens centered both axes, scrolls when taller than `90vh`.
- [ ] All selects show dark options with white text.
- [ ] No fixed Navbar repetition or dev-toolbar in the screenshot.
- [ ] Text contrast stays readable on the blurred background.
