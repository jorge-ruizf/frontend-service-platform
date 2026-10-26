import { test, expect, providerAccount, loginViaApi } from "../fixtures/auth";
import { shootElement } from "../fixtures/screenshots";

/**
 * HU-02 smoke: the provider onboarding view is authenticated, renders the
 * glassmorphism form, and persists through the real backend endpoint.
 *
 * The visual step saves a screenshot so the glass contrast/alignment can be
 * inspected per the AGENTS.md verification protocol. The persistence test
 * writes back the account's original values so it can be re-run without
 * leaving the shared dev database mutated.
 */

const SCREENSHOT_DIR = "test-results/screenshots";
const ONBOARDING_PATH = "/api/users/me/provider-onboarding";

test.describe("Provider onboarding (HU-02)", () => {
  test("shows the sign-in guard to unauthenticated visitors", async ({ page }) => {
    await page.goto("/dashboard/onboarding");

    await expect(page.locator("#auth-guard")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();
    await expect(page.locator("#onboarding-content")).toBeHidden();
  });

  test("provider sees the form prefilled from GET /api/users/me", async ({ providerPage }) => {
    await providerPage.goto("/dashboard/onboarding");

    await expect(providerPage.locator("#onboarding-content")).toBeVisible();
    await expect(providerPage.locator("#auth-guard")).toBeHidden();

    const typeSelect = providerPage.locator("#ob-provider-type");
    await expect(typeSelect).toBeVisible();
    // The seeded provider is already onboarded, so a catalog id is selected.
    await expect(typeSelect).not.toHaveValue("");
    await expect(providerPage.locator("#ob-phone")).not.toHaveValue("");
  });

  test("glassmorphism form renders and persists through PUT /provider-onboarding", async ({
    request,
    providerPage,
  }) => {
    const account = providerAccount();
    const { jwt } = await loginViaApi(request, account);

    // Remember the original values so the test leaves the account untouched.
    const before = await request.get(`http://localhost:8080/api/users/me`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    const original = await before.json();
    expect(original.idUsuario).toBeTruthy();

    await providerPage.goto("/dashboard/onboarding");
    await expect(providerPage.locator("#onboarding-content")).toBeVisible();

    // Visual verification of the glass card contrast / alignment.
    await shootElement(providerPage, "#onboarding-content", `${SCREENSHOT_DIR}/provider-onboarding.png`);

    const newPhone = "3009998877";
    await providerPage.locator("#ob-provider-type").selectOption("2");
    await providerPage.locator("#ob-phone").fill(newPhone);
    await providerPage.locator("#ob-description").fill("Smoke test — barber profile.");

    await providerPage.locator("#ob-submit").click();

    const successBox = providerPage.locator("#form-success");
    await expect(successBox).toBeVisible();
    await expect(successBox).toContainText("Profile saved");

    // Redirects to the services dashboard on success.
    await providerPage.waitForURL("**/dashboard/servicios", { timeout: 15_000 });

    try {
      // Requirement 1: the backend really stored the new values.
      const after = await request.get(`http://localhost:8080/api/users/me`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      const profile = await after.json();
      expect(profile.idTipoProveedor).toBe(2);
      expect(profile.telefono).toBe(newPhone);
      expect(profile.notasEspeciales).toBe("Smoke test — barber profile.");
    } finally {
      // Restore the original onboarding data for the shared dev account.
      await request.put(`http://localhost:8080${ONBOARDING_PATH}`, {
        headers: { Authorization: `Bearer ${jwt}` },
        data: {
          idTipoProveedor: original.idTipoProveedor,
          telefono: original.telefono,
          notasEspeciales: original.notasEspeciales,
        },
      });
    }
  });

  test("client role is blocked by the frontend guard", async ({ clientPage }) => {
    await clientPage.goto("/dashboard/onboarding");

    // Clients never reach the provider form (role check is client-side; the
    // backend additionally returns 403 for non-PROVEEDOR tokens).
    await expect(clientPage.locator("#auth-guard")).toBeVisible();
    await expect(clientPage.locator("#onboarding-content")).toBeHidden();
  });
});
