import { test, expect } from "../fixtures/auth";
import { shootElement } from "../fixtures/screenshots";

/**
 * HU-14 — 1:1 backend slot mapping.
 *
 * The booking panel must render exactly the ranges returned by
 * `GET /api/availability`, without client-side subdivision. This spec mocks a
 * response with three distinct durations/states to prove the mapping:
 *   • one chip per server slot, in server order,
 *   • each chip shows the real `horaInicio – horaFin` range,
 *   • no chips are invented for the 12:00–14:00 split-shift gap,
 *   • OCUPADA disables its chip and keeps the server label,
 *   • no duration warning banner is rendered.
 *
 * No reservation is created: POST /api/reservations is irreversible.
 */

const OUT = "test-results";
const FECHA = "2026-11-10"; // future date; the API is mocked below

const MOCK = {
  fecha: FECHA,
  idServicio: 6,
  duracionMinutos: 300,
  slots: [
    { horaInicio: "09:00:00", horaFin: "10:00:00", estado: "LIBRE" },
    { horaInicio: "10:00:00", horaFin: "12:00:00", estado: "OCUPADA" },
    { horaInicio: "14:00:00", horaFin: "15:30:00", estado: "LIBRE" },
  ],
};

const EXPECTED = [
  { start: "09:00", end: "10:00" },
  { start: "10:00", end: "12:00" },
  { start: "14:00", end: "15:30" },
];

test.describe("HU-14 — server slots rendered 1:1", () => {
  test("renders every server range as one chip with its real duration", async ({
    clientPage,
  }) => {
    await clientPage.route("**/api/availability**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK),
      });
    });

    await clientPage.goto("/");
    const card = clientPage
      .locator("#services-grid .detail-target")
      .filter({ hasText: "Lavado de Tapiceria" })
      .first();
    await expect(card).toBeVisible();
    await card.click();
    await expect(clientPage.locator("#booking-panel")).toBeVisible();

    const [response] = await Promise.all([
      clientPage.waitForResponse(
        (r) =>
          r.url().includes("/api/availability") &&
          r.url().includes(encodeURIComponent(FECHA))
      ),
      clientPage.locator("#booking-date").fill(FECHA),
    ]);
    expect(response.status()).toBe(200);

    const chips = clientPage.locator("#booking-slots [data-hora]");
    await expect(chips).toHaveCount(MOCK.slots.length);

    const starts = await chips.evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-hora"))
    );
    expect(starts).toEqual(EXPECTED.map((slot) => slot.start));

    // Each chip exposes the backend's real end time, not a derived one.
    for (const slot of EXPECTED) {
      const chip = clientPage.locator(
        `#booking-slots [data-hora="${slot.start}"]`
      );
      await expect(chip).toHaveText(`${slot.start} – ${slot.end}`);
      await expect(chip).toHaveAttribute("data-fin", slot.end);
    }

    // The split-shift gap must not be filled with invented slots.
    for (const hora of ["12:00", "12:30", "13:00", "13:30"]) {
      await expect(
        clientPage.locator(`#booking-slots [data-hora="${hora}"]`)
      ).toHaveCount(0);
    }

    // OCUPADA is disabled and explains itself.
    const booked = clientPage.locator('#booking-slots [data-hora="10:00"]');
    await expect(booked).toBeDisabled();
    await expect(booked).toHaveAttribute("title", "Booked");

    // Two of the three server slots are free.
    await expect(clientPage.locator("#booking-slots .slot-btn")).toHaveCount(2);

    // The 30-minute session note and duration warning are gone.
    await expect(clientPage.getByText(/30-minute slots/i)).toHaveCount(0);
    await expect(clientPage.locator("#booking-duration-note")).toHaveCount(0);

    await clientPage.locator("#booking-date").blur();
    await shootElement(
      clientPage,
      "#booking-panel",
      `${OUT}/hu14-server-slots.png`
    );
  });
});
