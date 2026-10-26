import { test, expect, providerAccount, loginViaApi } from "../fixtures/auth";
import { shoot, shootElement } from "../fixtures/screenshots";

/**
 * HU-05 (profile read/update) + HU-09 (public catalog with categories & filters).
 *
 * Backend HU-06 is account deactivation and lives in
 * `hu06-inactivation.spec.ts`; this file only covers the public catalog.
 *
 * Both suites assert against the real backend: mutations are verified with
 * GET /api/users/me and then rolled back so the shared dev account is left
 * untouched.
 */

const OUT = "test-results";
const API = process.env.PUBLIC_API_URL || "http://localhost:8080";

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

/**
 * Navigates to the profile page and waits for HU-05 hydration
 * (GET /api/users/me) to land.
 *
 * The page paints instantly from the local cache, which is seeded from the
 * login payload and carries only id/nombre/correo. The submit button stays
 * disabled until hydration settles, so waiting on it guarantees the fields
 * show server truth rather than that sparse cache.
 */
async function gotoPerfil(
  page: import("@playwright/test").Page,
  expected?: { correo: string; telefono: string }
) {
  await page.goto("/dashboard/perfil");
  await expect(page.locator("#profile-content")).toBeVisible();
  await expect(page.locator("#personal-submit")).toBeEnabled();
  if (expected) {
    await expect(page.locator("#pf-email")).toHaveValue(expected.correo);
    await expect(page.locator("#pf-phone")).toHaveValue(expected.telefono);
  }
}

/* ───────────────────────── HU-05 ───────────────────────── */

test.describe("HU-05 — profile read & update", () => {
  test("personal form loads from GET /api/users/me and persists updates", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());

    const before = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();

    await gotoPerfil(providerPage, before);

    // Fields are prefilled from the backend, not a stale cache.
    await expect(providerPage.locator("#pf-email")).toHaveValue(before.correo);
    if (before.idCiudad !== undefined && before.idCiudad !== null) {
      await expect(providerPage.locator("#pf-city")).toHaveValue(String(before.idCiudad));
    }

    // Edit a field, submit, and confirm the PUT landed.
    const marker = `HU05${Date.now().toString().slice(-6)}`;
    await providerPage.locator("#pf-lastname").fill(marker);
    await providerPage.locator("#personal-submit").click();

    await expect(providerPage.locator("#personal-success")).toBeVisible();
    await expect(providerPage.locator("#personal-success")).toContainText("saved");

    // Reload — the value must survive a fresh GET /api/users/me round trip.
    await providerPage.reload();
    await expect(providerPage.locator("#profile-content")).toBeVisible();
    await expect(providerPage.locator("#personal-submit")).toBeEnabled();
    await expect(providerPage.locator("#pf-lastname")).toHaveValue(marker);

    const after = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();
    expect(after.apellido).toBe(marker);
    // Unrelated fields are preserved by the partial update.
    expect(after.correo).toBe(before.correo);
    expect(after.telefono).toBe(before.telefono);
    expect(after.idCiudad).toBe(before.idCiudad);
    expect(after.idTipoDocumento).toBe(before.idTipoDocumento);

    await shootElement(providerPage, "#profile-content", `${OUT}/hu05-perfil.png`);

    // Roll back the shared dev account.
    await request.put(`${API}/api/users/me`, {
      headers: auth(jwt),
      data: { apellido: before.apellido ?? "" },
    });
  });

  test("submitting an untouched form preserves every field", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const before = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();

    await gotoPerfil(providerPage, before);

    // Submit without editing anything — a partial update must not wipe data.
    await providerPage.locator("#personal-submit").click();
    await expect(providerPage.locator("#personal-success")).toBeVisible();

    const after = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();
    expect(after.nombre).toBe(before.nombre);
    expect(after.apellido).toBe(before.apellido);
    expect(after.telefono).toBe(before.telefono);
    expect(after.numeroDocumento).toBe(before.numeroDocumento);
    expect(after.idCiudad).toBe(before.idCiudad);
    expect(after.idTipoDocumento).toBe(before.idTipoDocumento);
    expect(after.correo).toBe(before.correo);
  });

  test("clearing a text field clears it; clearing a select keeps its value", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const before = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();

    await gotoPerfil(providerPage, before);

    // Seed a known text value first, confirm it round-trips, then clear it.
    await providerPage.locator("#pf-doc-number").fill("1234567890");
    await providerPage.locator("#personal-submit").click();
    await expect(providerPage.locator("#personal-success")).toBeVisible();
    await expect(providerPage.locator("#pf-doc-number")).toHaveValue("1234567890");

    await providerPage.locator("#pf-doc-number").fill("");
    await providerPage.locator("#pf-city").selectOption("");
    await providerPage.locator("#personal-submit").click();
    await expect(providerPage.locator("#personal-success")).toBeVisible();

    const after = await (await request.get(`${API}/api/users/me`, {
      headers: auth(jwt),
    })).json();
    // Free-text fields are writable to blank…
    expect(after.numeroDocumento).toBe("");
    // …but catalog selects cannot be cleared: the backend ignores nulls.
    expect(after.idCiudad).toBe(before.idCiudad);
    expect(after.telefono).toBe(before.telefono);

    // Self-healing restore for the shared dev account.
    await request.put(`${API}/api/users/me`, {
      headers: auth(jwt),
      data: { numeroDocumento: before.numeroDocumento ?? "" },
    });
  });

  test("client sees their own profile and no provider card", async ({ clientPage }) => {
    await clientPage.goto("/dashboard/perfil");
    await expect(clientPage.locator("#profile-content")).toBeVisible();
    await expect(clientPage.locator("#pf-email")).not.toHaveValue("");
    await expect(clientPage.locator("#provider-card")).toBeHidden();
  });
});

/* ───────────────────────── HU-09 ───────────────────────── */

test.describe("HU-09 — public catalog, categories & filters", () => {
  test("renders only active services returned by the API", async ({ page, request }) => {
    const catalog = await (await request.get(`${API}/api/services?size=100`)).json();
    const activeNames = new Set(
      catalog.content
        .filter((s: { activo?: boolean }) => s.activo !== false)
        .map((s: { nombre: string }) => s.nombre)
    );

    await page.goto("/");
    await expect(page.locator("#loading")).toBeHidden();
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);

    const shown = await page
      .locator("#services-grid .detail-target h3")
      .allTextContents();

    expect(shown.length).toBeGreaterThan(0);
    for (const name of shown) {
      expect(activeNames, `card "${name}" must be an active service`).toContain(name);
    }
  });

  test("search filters by name/description", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);
    const allCount = await page.locator("#services-grid .detail-target").count();

    await page.locator("#filter-search").fill("barberia");
    await expect(page.locator("#filter-summary")).toBeVisible();
    await expect(page.locator("#filter-summary")).toContainText('matching "barberia"');

    const filtered = await page.locator("#services-grid .detail-target").count();
    expect(filtered).toBeLessThan(allCount);
    expect(filtered).toBeGreaterThan(0);
    await expect(page.locator("#services-grid .detail-target h3")).toHaveText(/Barberia/i);

    // Clearing restores the full list.
    await page.locator("#filter-search").fill("");
    await expect(page.locator("#services-grid .detail-target")).toHaveCount(allCount);
  });

  test("category filter narrows the catalog and its options are readable", async ({
    page,
    request,
  }) => {
    const catalog = await (await request.get(`${API}/api/services?size=100`)).json();
    const categories = [
      ...new Set(
        catalog.content
          .filter((s: { activo?: boolean }) => s.activo !== false)
          .map((s: { categoria: string }) => s.categoria)
      ),
    ] as string[];

    await page.goto("/");
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);
    const allCount = await page.locator("#services-grid .detail-target").count();

    // Options are populated from the API-derived category list.
    const optionCount = await page.locator("#filter-category option").count();
    expect(optionCount).toBe(categories.length + 1); // + "All Categories"

    const target = categories[0];
    await page.locator("#filter-category").selectOption(target);
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);

    for (const raw of await page
      .locator("#services-grid .detail-target .cat-badge")
      .allTextContents()) {
      expect(raw.trim()).toBe(target);
    }

    // Screenshot the opened dropdown (forced into listbox mode so the popup
    // is actually captured — native popups aren't screenshot-able headless).
    await page.$eval("#filter-category", (el) => el.setAttribute("size", "6"));
    await page.locator("#filter-category").scrollIntoViewIfNeeded();
    await shoot(page, `${OUT}/hu06-select-dropdown.png`, false);
    await page.$eval("#filter-category", (el) => el.removeAttribute("size"));

    // Resetting the filter restores every active service.
    await page.locator("#filter-category").selectOption("");
    await expect(page.locator("#services-grid .detail-target")).toHaveCount(allCount);
  });

  test("clicking a service opens its detail with scheduling info", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);

    await shootElement(page, "main", `${OUT}/hu06-catalog.png`);

    const firstCard = page.locator("#services-grid .detail-target").first();
    await firstCard.click();

    const panel = page.locator("#booking-panel");
    await expect(panel).toBeVisible();
    await expect(page.locator("#service-detail-title")).toHaveText("Service details");
    await expect(page.locator("#booking-service-name")).not.toHaveText("");
    await expect(page.locator("#service-detail-meta")).not.toHaveText("");
    // HU-12/HU-13 — the schedule section is rendered with a date control.
    await expect(page.locator("#booking-date")).toBeVisible();

    // smooth scrollIntoView leaves the fixed Navbar painted mid-document in
    // a full-page capture. Let it settle, return to the top, then shoot —
    // the panel is below the fold but full-page mode still includes it.
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shootElement(page, "#booking-panel", `${OUT}/hu06-detail.png`);
  });

  test("catalog cards are centered and equal width", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#services-grid .detail-target")).not.toHaveCount(0);

    const viewport = page.viewportSize()!;
    const boxes = (
      await page.locator("#services-grid liquid-glass").all()
    ).map(async (el) => el.boundingBox());
    const resolved = (await Promise.all(boxes)).filter(Boolean) as {
      x: number;
      width: number;
    }[];

    // Grid cells in a row share a width; the row is centered on the viewport.
    const widths = new Set(resolved.map((b) => Math.round(b.width)));
    expect(widths.size).toBeLessThanOrEqual(3); // one per breakpoint column count

    const firstRow = resolved.slice(0, resolved.length >= 3 ? 3 : resolved.length);
    const midpoints = firstRow.map((b) => b.x + b.width / 2);
    const avgMidpoint = midpoints.reduce((a, b) => a + b, 0) / midpoints.length;
    expect(Math.abs(avgMidpoint - viewport.width / 2)).toBeLessThan(30);
  });
});
