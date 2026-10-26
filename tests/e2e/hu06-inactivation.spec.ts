import { test, expect, clientAccount, loginViaApi } from "../fixtures/auth";
import { findFreeSlot } from "../fixtures/slots";
import { shoot } from "../fixtures/screenshots";

/**
 * HU-06 — account deactivation through `PATCH /api/users/me/inactivate`.
 *
 * The endpoint is irreversible and there is no reactivation or delete-user
 * endpoint, so every test here uses a **disposable timestamped account** and
 * never touches the shared TEST_CLIENT_* / TEST_PROVIDER_* users.
 *
 * Data impact (documented residue):
 *   • one permanently inactive client per success-path run
 *   • one permanently active client + one permanent reservation per
 *     blocked-path run (reservations cannot be cancelled)
 */

const API = process.env.PUBLIC_API_URL || "http://localhost:8080";
const OWNED_SERVICE_ID = 6;

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

interface Disposable {
  correo: string;
  password: string;
  jwt: string;
  idUsuario: number;
}

async function registerDisposable(
  request: import("@playwright/test").APIRequestContext,
  prefix: string
): Promise<Disposable> {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const correo = `qa.${prefix}.${stamp}@example.com`;
  const password = "QaPass1234!";

  const created = await request.post(`${API}/api/users/register`, {
    data: { nombre: `QA ${prefix}`, correo, password, idRol: 1 },
  });
  expect(created.status()).toBe(201);

  const login = await request.post(`${API}/api/auth/login`, {
    data: { correo, password },
  });
  expect(login.ok()).toBe(true);
  const session = (await login.json()) as { jwt: string; idUsuario: number };

  return { correo, password, jwt: session.jwt, idUsuario: session.idUsuario };
}

test.describe("HU-06 — account deactivation", () => {
  test("blocks deactivation while the account has an active reservation", async ({
    request,
  }) => {
    const disposable = await registerDisposable(request, "blocked");

    const slot = await findFreeSlot(request, disposable.jwt, OWNED_SERVICE_ID);
    test.skip(
      !slot,
      "No free slot in the available scan window — cannot create the blocking reservation."
    );

    const booking = await request.post(`${API}/api/reservations`, {
      headers: auth(disposable.jwt),
      data: {
        idServicio: OWNED_SERVICE_ID,
        fecha: slot!.fecha,
        fechaInicio: slot!.hora,
      },
    });
    expect(booking.status()).toBeLessThan(300);

    const patch = await request.patch(`${API}/api/users/me/inactivate`, {
      headers: auth(disposable.jwt),
      data: { confirmar: true },
    });

    const patchBody = (await patch.json()) as { error?: string };
    expect(patch.status()).toBe(400);
    expect(patchBody.error).toMatch(/reservas activas/i);

    // The account survives the rejected deactivation and keeps working.
    const me = await request.get(`${API}/api/users/me`, {
      headers: auth(disposable.jwt),
    });
    expect(me.status()).toBe(200);
    expect((await me.json()).estadoCuenta).toBe("ACTIVA");
  });

  test("persists deactivation and revokes the JWT for a clean account", async ({
    request,
  }) => {
    const disposable = await registerDisposable(request, "clean");

    const patch = await request.patch(`${API}/api/users/me/inactivate`, {
      headers: auth(disposable.jwt),
      data: { confirmar: true },
    });
    const patchBody = (await patch.json()) as { message?: string };
    expect(patch.status()).toBe(200);
    expect(patchBody.message).toMatch(/inactiv/i);

    // The old JWT is rejected by the security filter (isEnabled() = false).
    const me = await request.get(`${API}/api/users/me`, {
      headers: auth(disposable.jwt),
    });
    expect([401, 403]).toContain(me.status());

    const relogin = await request.post(`${API}/api/auth/login`, {
      data: { correo: disposable.correo, password: disposable.password },
    });
    expect(relogin.ok()).toBe(false);
  });

  test("deactivation modal opens with the server-preflight copy", async ({
    clientPage,
  }) => {
    // Shared client account: open the modal but NEVER confirm — the endpoint
    // is irreversible and must not be called on TEST_CLIENT_*.
    await clientPage.goto("/dashboard/perfil");
    await expect(clientPage.locator("#profile-content")).toBeVisible();
    await clientPage.locator("#deactivate-btn").click();

    await expect(clientPage.locator("#deactivate-modal")).toBeVisible();
    await expect(clientPage.locator("#pending-loading")).toBeHidden();

    // Viewport capture: the dialog is fixed/centered, so full-page stitching
    // adds nothing but the page-length seam.
    await shoot(clientPage, "test-results/hu06-deactivation-modal.png", false);
  });

  test("shared client credentials still work (deactivation was not triggered)", async ({
    request,
  }) => {
    const session = await loginViaApi(request, clientAccount());
    expect(session.idUsuario).toBeGreaterThan(0);
  });
});
