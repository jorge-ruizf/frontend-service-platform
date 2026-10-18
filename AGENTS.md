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

## ⚙️ Backend Principles
- **Architecture:** Modular Monolith (Spring Boot 3 / Package-by-feature under `modules/`).
- **Encapsulation:** No cross-module repository imports. All cross-domain operations go through dedicated Lookup Facades.
- **Database:** Neon PostgreSQL. Do NOT modify schema directly unless verified against live information_schema.

## 🧪 Testing & Verification Protocol
1. Before committing frontend work, run local build (`npm run build`).
2. Capture screenshot using Playwright to inspect Glassmorphism contrast and alignment.
3. Validate API responses against backend Swagger endpoints before mocking.
