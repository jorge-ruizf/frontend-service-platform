import { test, expect, clientAccount, providerAccount, loginViaApi } from "../fixtures/auth";
import { findFreeSlot } from "../fixtures/slots";
import { shootElement } from "../fixtures/screenshots";

/**
 * HU-14 — live availability.
 *
 * `GET /api/availability?serviceId=&fecha=` is authenticated for every role and
 * is the only authoritative source of `LIBRE | OCUPADA | BLOQUEADA` slots.
 * These tests prove the API contract and that the booking panel renders the
 * server response instead of the old local/indicative grid.
 */

const API = process.env.PUBLIC_API_URL || "http://localhost:8080";
const OWNED_SERVICE_ID = 6;

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

const hhmm = (hhmmss: string) => hhmmss.slice(0, 5);

test.describe("HU-14 — availability API", () => {
  test("requires authentication and a fecha", async ({ request }) => {
    const unauth = await request.get(
      `${API}/api/availability?serviceId=${OWNED_SERVICE_ID}&fecha=2026-11-03`
    );
    expect(unauth.status()).toBe(401);

    const { jwt } = await loginViaApi(request, clientAccount());

    const missingFecha = await request.get(
      `${API}/api/availability?serviceId=${OWNED_SERVICE_ID}`,
      { headers: auth(jwt) }
    );
    expect(missingFecha.status()).toBe(400);

    const missingService = await request.get(
      `${API}/api/availability?fecha=2026-11-03`,
      { headers: auth(jwt) }
    );
    expect(missingService.status()).toBe(400);
  });

  test("returns LIBRE/OCUPADA/BLOQUEADA slots to clients and providers", async ({
    request,
  }) => {
    const client = await loginViaApi(request, clientAccount());
    const provider = await loginViaApi(request, providerAccount());
    const free = await findFreeSlot(request, client.jwt, OWNED_SERVICE_ID);
    test.skip(!free, "No free slot in the available scan window to probe.");

    for (const jwt of [client.jwt, provider.jwt]) {
      const res = await request.get(
        `${API}/api/availability?serviceId=${OWNED_SERVICE_ID}&fecha=${free!.fecha}`,
        { headers: auth(jwt) }
      );
      expect(res.status()).toBe(200);

      const body = (await res.json()) as {
        idServicio: number;
        fecha: string;
        slots: { horaInicio: string; horaFin: string; estado: string }[];
      };
      expect(body.idServicio).toBe(OWNED_SERVICE_ID);
      expect(body.fecha).toBe(free!.fecha);
      expect(body.slots.length).toBeGreaterThan(0);

      const states = new Set(["LIBRE", "OCUPADA", "BLOQUEADA"]);
      for (const slot of body.slots) {
        expect(states.has(slot.estado), `unexpected state ${slot.estado}`).toBe(true);
        expect(slot.horaInicio).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      }
      expect(body.slots.some((s) => s.estado === "LIBRE")).toBe(true);
    }
  });
});

test.describe("HU-14 — booking panel renders the API grid", () => {
  test("chips mirror the server slots and empty days explain themselves", async ({
    request,
    clientPage,
  }) => {
    const client = await loginViaApi(request, clientAccount());
    const free = await findFreeSlot(request, client.jwt, OWNED_SERVICE_ID);
    test.skip(!free, "No free slot in the available scan window to probe.");

    await clientPage.goto("/");
    const card = clientPage
      .locator("#services-grid .detail-target")
      .filter({ hasText: "Lavado de Tapiceria" })
      .first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(clientPage.locator("#booking-panel")).toBeVisible();

    const [availabilityResponse] = await Promise.all([
      clientPage.waitForResponse(
        (r) =>
          r.url().includes("/api/availability") &&
          r.url().includes(encodeURIComponent(free!.fecha))
      ),
      clientPage.locator("#booking-date").fill(free!.fecha),
    ]);

    expect(availabilityResponse.status()).toBe(200);
    const body = (await availabilityResponse.json()) as {
      slots: { horaInicio: string; horaFin: string; estado: string }[];
    };

    const rendered = clientPage.locator("#booking-slots [data-hora]");

    // 1:1 mapping: one chip per server slot, in the order the API returned.
    await expect(rendered).toHaveCount(body.slots.length);

    const starts = await rendered.evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-hora"))
    );
    expect(starts).toEqual(body.slots.map((slot) => hhmm(slot.horaInicio)));

    // Each chip shows the server's real range, not a forced subdivision.
    for (const slot of body.slots) {
      const chip = clientPage.locator(
        `#booking-slots [data-hora="${hhmm(slot.horaInicio)}"]`
      );
      await expect(chip).toContainText(
        `${hhmm(slot.horaInicio)} – ${hhmm(slot.horaFin)}`
      );
      await expect(chip).toHaveAttribute("data-fin", hhmm(slot.horaFin));
    }

    // Only LIBRE slots are selectable; OCUPADA/BLOQUEADA stay disabled and
    // keep their server label.
    const freeCount = body.slots.filter((slot) => slot.estado === "LIBRE").length;
    await expect(clientPage.locator("#booking-slots .slot-btn")).toHaveCount(
      freeCount
    );

    for (const slot of body.slots.filter((s) => s.estado !== "LIBRE")) {
      const chip = clientPage.locator(
        `#booking-slots [data-hora="${hhmm(slot.horaInicio)}"]`
      );
      await expect(chip).toBeDisabled();
      await expect(chip).toHaveAttribute(
        "title",
        slot.estado === "OCUPADA" ? "Booked" : "Blocked by the provider"
      );
    }

    // Sunday is outside service 6's Mon/Tue schedule → empty grid message.
    const sunday = await (async () => {
      const d = new Date();
      d.setDate(d.getDate() + ((7 - (d.getDay() || 7) + 7) % 7 || 7));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
    })();

    await Promise.all([
      clientPage.waitForResponse(
        (r) =>
          r.url().includes("/api/availability") &&
          r.url().includes(encodeURIComponent(sunday))
      ),
      clientPage.locator("#booking-date").fill(sunday),
    ]);
    await expect(clientPage.locator("#booking-slots-empty")).toContainText(
      /no bookable times/i
    );

    // Drop focus/selection so the date input is not captured mid-edit.
    await clientPage.locator("#booking-date").blur();

    // Element capture: shows the whole panel and avoids the fixed Navbar being
    // stitched mid-image by full-page mode.
    await shootElement(
      clientPage,
      "#booking-panel",
      "test-results/hu14-availability.png"
    );
  });

  test("signed-out visitors are told to sign in instead of seeing fake slots", async ({
    page,
  }) => {
    await page.goto("/");
    const card = page.locator("#services-grid .detail-target").first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(page.locator("#booking-panel")).toBeVisible();

    // No JWT is seeded in this context, so the panel must not call the API.
    await expect(page.locator("#booking-slots-empty")).toContainText(/sign in/i);
    await expect(page.locator("#booking-slots .slot-btn")).toHaveCount(0);
  });
});
