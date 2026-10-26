import { test, expect, providerAccount, loginViaApi } from "../fixtures/auth";
import { shoot } from "../fixtures/screenshots";

/**
 * HU-07 — category management through `GET/POST /api/categories`.
 *
 * Categories cannot be deleted, so each run creates one uniquely-named
 * category (documented residue). Duplicate creation must surface the backend
 * 400 instead of silently succeeding in localStorage.
 */

const API = process.env.PUBLIC_API_URL || "http://localhost:8080";
const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

test.describe("HU-07 — categories", () => {
  test("lists real categories and rejects duplicates with the server message", async ({
    request,
    providerPage,
  }) => {
    const provider = await loginViaApi(request, providerAccount());
    const nombre = `QA Cat ${Date.now().toString().slice(-6)}`;

    await providerPage.goto("/dashboard/servicios");
    await expect(providerPage.locator("#services-content")).toBeVisible();

    // Create through the UI.
    await providerPage.locator("#open-category-modal").click();
    await expect(providerPage.locator("#category-modal")).toBeVisible();
    await providerPage.locator("#cat-name").fill(nombre);

    await shoot(providerPage, "test-results/hu07-category-modal.png", false);

    await providerPage.locator("#category-submit").click();
    await expect(providerPage.locator("#category-success")).toContainText(nombre);

    // The badge list is rendered from the API refresh.
    await expect(
      providerPage.locator("#categories-list").filter({ hasText: nombre })
    ).toHaveCount(1);

    // The API agrees, and an authenticated GET sees the new category.
    const list = await request.get(`${API}/api/categories`, {
      headers: auth(provider.jwt),
    });
    expect(list.status()).toBe(200);
    const categories = (await list.json()) as { nombre: string }[];
    expect(categories.map((c) => c.nombre)).toContain(nombre);

    // Duplicate: the backend owns uniqueness; surface its 400 verbatim.
    const duplicate = await request.post(`${API}/api/categories`, {
      headers: auth(provider.jwt),
      data: { nombre },
    });
    expect(duplicate.status()).toBe(400);
    expect((await duplicate.json()).error).toMatch(/ya existe/i);

    // And the modal must show that error instead of a fake success.
    await expect(providerPage.locator("#category-modal")).toBeHidden();
    await providerPage.locator("#open-category-modal").click();
    await providerPage.locator("#cat-name").fill(nombre);
    await providerPage.locator("#category-submit").click();
    await expect(providerPage.locator("#category-error")).toContainText(/ya existe/i);
  });

  test("create-service datalist is fed from the category API", async ({
    providerPage,
  }) => {
    await providerPage.goto("/dashboard/servicios/nuevo");
    await expect(providerPage.locator("#form-content")).toBeVisible();

    // The datalist is filled asynchronously after GET /api/categories.
    await expect(providerPage.locator("#category-list option").first()).toBeAttached();
    const values = await providerPage
      .locator("#category-list option")
      .evaluateAll((els) => els.map((e) => e.getAttribute("value")));
    expect(values.length).toBeGreaterThan(0);
    expect(values).toContain("Hogar");
  });
});
