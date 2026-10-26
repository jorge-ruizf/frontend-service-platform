import { test, expect, providerAccount, loginViaApi } from "../fixtures/auth";
import { shoot } from "../fixtures/screenshots";

/**
 * HU-10 — provider service editing through `PUT /api/services/{id}`.
 *
 * ── Backend data caveat (surfaced, not fixed here) ──────────────────────
 * `ServiceServiceImpl.updateService` validates `idRecursos` against the
 * `Recursos` table, which is empty in the current Neon database. Every existing
 * service references resource 1, so the API answers
 * `400 "El recurso seleccionado no existe"` even for the owner.
 *
 * The frontend integration is still exercised end-to-end: the modal must send
 * the complete full-replace payload (name, description, category, duration,
 * price, idRecursos) and surface the server message instead of faking a local
 * success.
 *
 * Foreign-service writes answer 400 on backend `main`; the 403 fix lives on an
 * unmerged branch, so this spec tolerates 400 or 403.
 */

const API = process.env.PUBLIC_API_URL || "http://localhost:8080";
const OWNED_SERVICE_ID = 6;
const FOREIGN_SERVICE_ID = 8;

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

interface Service {
  id: number;
  nombre: string;
  descripcion: string;
  categoria: string;
  duracion: number;
  precio: number;
  idRecursos: number;
}

async function getOwnedService(
  request: import("@playwright/test").APIRequestContext,
  idProveedor: number
): Promise<Service> {
  const page = await (
    await request.get(`${API}/api/services?providerId=${idProveedor}&size=100`)
  ).json();
  const service = page.content.find((s: Service) => s.id === OWNED_SERVICE_ID);
  expect(service, `service ${OWNED_SERVICE_ID} must belong to the test provider`).toBeTruthy();
  return service;
}

test.describe("HU-10 — edit an owned service", () => {
  test("sends the full replace payload and surfaces the backend rejection", async ({
    request,
    providerPage,
  }) => {
    const provider = await loginViaApi(request, providerAccount());
    const original = await getOwnedService(request, provider.idUsuario);

    const stamp = Date.now().toString().slice(-6);
    const edited = {
      descripcion: `QA HU10 edit ${stamp}`,
      duracion: 45,
      precio: 123000,
    };

    await providerPage.goto("/dashboard/servicios");
    await expect(providerPage.locator("#services-content")).toBeVisible();

    const row = providerPage
      .locator("#services-table-body tr")
      .filter({ hasText: original.nombre });
    await expect(row).toHaveCount(1);
    await row.locator(".edit-btn").click();

    await expect(providerPage.locator("#edit-modal")).toBeVisible();
    await providerPage.locator("#edit-description").fill(edited.descripcion);
    await providerPage.locator("#edit-duration").fill(String(edited.duracion));
    await providerPage.locator("#edit-price").fill(String(edited.precio));

    await shoot(providerPage, "test-results/hu10-edit-service-modal.png", false);

    const [putRequest, putResponse] = await Promise.all([
      providerPage.waitForRequest(
        (r) =>
          r.url().includes(`/api/services/${OWNED_SERVICE_ID}`) &&
          r.method() === "PUT"
      ),
      providerPage.waitForResponse(
        (r) =>
          r.url().includes(`/api/services/${OWNED_SERVICE_ID}`) &&
          r.request().method() === "PUT"
      ),
      providerPage.locator("#edit-submit").click(),
    ]);

    // Full-replace contract: the UI must resend every required field, not just
    // the three inputs it exposes.
    expect(putRequest.postDataJSON()).toMatchObject({
      nombre: original.nombre,
      descripcion: edited.descripcion,
      categoria: original.categoria,
      duracion: edited.duracion,
      precio: edited.precio,
      idRecursos: original.idRecursos,
    });

    // The seeded data cannot satisfy the resource FK, so the backend rejects.
    expect(putResponse.status()).toBe(400);
    const body = (await putResponse.json()) as { error?: string };
    expect(body.error).toMatch(/recurso seleccionado no existe/i);

    // …and the modal shows that exact server message, with no fake success.
    await expect(providerPage.locator("#edit-error")).toContainText(
      /recurso seleccionado no existe/i
    );
    await expect(providerPage.locator("#edit-success")).toBeHidden();

    // The service is untouched because the write was rejected.
    const after = await getOwnedService(request, provider.idUsuario);
    expect(after.descripcion).toBe(original.descripcion);
    expect(after.duracion).toBe(original.duracion);
    expect(Number(after.precio)).toBe(Number(original.precio));

    // Close the modal so the dev overlay does not linger in later shots.
    await providerPage
      .locator("#edit-modal")
      .getByRole("button", { name: "Cancel" })
      .click();
  });

  test("rejects edits to a foreign service (400 today, 403 after the backend fix)", async ({
    request,
  }) => {
    const provider = await loginViaApi(request, providerAccount());

    const res = await request.put(`${API}/api/services/${FOREIGN_SERVICE_ID}`, {
      headers: auth(provider.jwt),
      data: {
        nombre: "QA foreign probe",
        descripcion: "must not be written",
        categoria: "Hogar",
        duracion: 30,
        precio: 1000,
        idRecursos: 1,
      },
    });

    expect(
      [400, 403],
      "foreign-service edits must be refused with 400 (current main) or 403 (unmerged fix)"
    ).toContain(res.status());
  });
});
