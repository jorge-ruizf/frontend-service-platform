import { test, expect, providerAccount, clientAccount, loginViaApi } from "../fixtures/auth";
import { findFreeSlot } from "../fixtures/slots";
import { shootElement } from "../fixtures/screenshots";

/**
 * HU-10 (client booking) · HU-12 (weekly schedule) · HU-13 (spot blocking) ·
 * HU-14 (provider reservations + service inactivation).
 *
 * Every write is verified against the real backend and then rolled back, so
 * the shared dev accounts (provider 18 / client 17) are left at their baseline
 * state no matter where a test fails.
 *
 * ── Contract facts these tests encode ────────────────────────────────────
 *  • `POST /api/schedules/service/{id}` is a FULL REPLACE (delete + insert).
 *    Saving therefore destroys anything omitted from the payload, which is
 *    why HU-12 must model multiple ranges per weekday.
 *  • Schedules are scoped to a *service*, not a provider: service 8 belongs to
 *    provider 19, so provider 18 gets 403 "Acceso denegado".
 *  • `POST /api/blocks/provider` rejects past dates, and `GET` only returns
 *    blocks dated today or later — so a block can never be "un-deleted" by
 *    rewriting its date.
 *  • `POST /api/reservations` is irreversible: there is no cancel or delete
 *    endpoint, so the booking below leaves a permanent row by design.
 */

const OUT = "test-results";
const API = process.env.PUBLIC_API_URL || "http://localhost:8080";

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

/** Owned by provider 18. Has Monday split shifts + a Tuesday window. */
const OWNED_SERVICE_ID = 6;
/** Owned by provider 19 — used for ownership-negative checks. */
const FOREIGN_SERVICE_ID = 8;

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Element screenshots of the relevant card: full-page captures stitch tall
 * glass surfaces and can double-expose the fixed Navbar/backdrop. See
 * `tests/fixtures/screenshots.ts`.
 */

function isoWeekMonday(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const jsDay = dt.getDay();
  dt.setDate(dt.getDate() - ((jsDay === 0 ? 7 : jsDay) - 1));
  return dt;
}

/** First occurrence of an ISO weekday (1=Mon … 7=Sun) strictly after today. */
function nextWeekdayOnOrAfter(isoDay: number, daysAhead = 1): string {
  const now = new Date();
  const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead);
  const cur = dt.getDay() === 0 ? 7 : dt.getDay();
  dt.setDate(dt.getDate() + ((isoDay - cur + 7) % 7));
  return toISO(dt);
}

/** Clicks the calendar forward until `iso` is inside the displayed week. */
async function gotoWeek(page: import("@playwright/test").Page, iso: string) {
  const target = isoWeekMonday(iso).getTime();
  const current = isoWeekMonday(toISO(new Date())).getTime();
  const weeks = Math.round((target - current) / (7 * 24 * 60 * 60 * 1000));

  await page.goto("/dashboard/agenda#calendar");
  await expect(page.locator("#cal-service")).toBeVisible();
  await expect(page.locator("#cal-service option")).not.toHaveCount(1);

  if (weeks > 0) {
    for (let i = 0; i < weeks; i++) await page.locator("#cal-next").click();
  } else if (weeks < 0) {
    for (let i = 0; i < -weeks; i++) await page.locator("#cal-prev").click();
  }

  await page.locator("#cal-service").selectOption(String(OWNED_SERVICE_ID));
  await expect(page.locator(".cal-column")).toHaveCount(7);
  // The app disables "+ Schedule" until the week GET settles — that is the
  // readiness signal that guarantees the grid and panel show server truth.
  await expect(page.locator("#cal-add-range")).toBeEnabled();
}

const columnFor = (page: import("@playwright/test").Page, iso: string) =>
  page.locator(`.cal-column[data-date="${iso}"]`);

/* ───────────────────────── HU-12 ───────────────────────── */

test.describe("HU-12 — weekly schedule (per service, full replace)", () => {
  test("renders split shifts for the same weekday as separate grid blocks", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const original = await (
      await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
      })
    ).json();

    // Service 6 owns two Monday windows — the grid must show two blocks, not
    // a single merged one, or the model has been flattened to one-per-day.
    const mondayRows = original.filter(
      (r: { idDiaSemana: number }) => r.idDiaSemana === 1
    );
    test.skip(
      mondayRows.length < 2,
      "Live schedule no longer has a Monday split shift to assert against."
    );

    const monday = nextWeekdayOnOrAfter(1, 1);
    await gotoWeek(providerPage, monday);

    const col = columnFor(providerPage, monday);
    await expect(col).toHaveCount(1);
    const active = await col.locator(".cal-active").count();
    expect(active).toBe(mondayRows.length);

    await shootElement(providerPage, "#tab-calendar", `${OUT}/hu12-calendar.png`);
  });

  test("saving from the side panel replaces the whole week and keeps split shifts", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const original = await (
      await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
      })
    ).json();

    const monday = nextWeekdayOnOrAfter(1, 1);
    await gotoWeek(providerPage, monday);

    try {
      await providerPage.locator("#cal-add-range").click();
      await expect(providerPage.locator("#cal-panel")).toBeVisible();
      await expect(providerPage.locator("#panel-schedule")).toBeVisible();

      await providerPage.locator("#sch-day").selectOption("1");
      await providerPage.locator("#sch-add-range").click();
      // Last range editor row is the one just appended.
      const starts = providerPage.locator(".sch-start");
      const ends = providerPage.locator(".sch-end");
      await starts.last().fill("19:00");
      await ends.last().fill("20:00");

      await providerPage.locator("#sch-save").click();
      await expect(providerPage.locator("#sch-success")).toBeVisible();

      const after = await (
        await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
          headers: auth(jwt),
        })
      ).json();

      // The full-replace payload must carry every pre-existing range.
      expect(after.length).toBe(original.length + 1);
      expect(after.filter((r: { idDiaSemana: number }) => r.idDiaSemana === 1)).toHaveLength(
        original.filter((r: { idDiaSemana: number }) => r.idDiaSemana === 1).length + 1
      );
      for (const row of original) {
        expect(
          after.some(
            (r: { idDiaSemana: number; horaInicio: string; horaFin: string }) =>
              r.idDiaSemana === row.idDiaSemana &&
              r.horaInicio === row.horaInicio &&
              r.horaFin === row.horaFin
          ),
          `pre-existing range ${row.horaInicio}-${row.horaFin} (day ${row.idDiaSemana}) survived the replace`
        ).toBe(true);
      }
    } finally {
      // Full replace again — restoring the original row set is the rollback.
      await request.post(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
        data: original.map(
          (r: { idDiaSemana: number; horaInicio: string; horaFin: string }) => ({
            idDiaSemana: r.idDiaSemana,
            horaInicio: r.horaInicio.slice(0, 5),
            horaFin: r.horaFin.slice(0, 5),
          })
        ),
      });
    }

    const restored = await (
      await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
      })
    ).json();
    expect(restored).toHaveLength(original.length);
  });

  test("removing one range deletes exactly that row and keeps the rest", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const readSchedule = async () =>
      (await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
      })).json();

    const original = await readSchedule();
    const mondayRows = original.filter(
      (r: { idDiaSemana: number }) => r.idDiaSemana === 1
    );
    test.skip(
      mondayRows.length < 2,
      "Live schedule no longer has a Monday split shift to remove."
    );

    const monday = nextWeekdayOnOrAfter(1, 1);
    await gotoWeek(providerPage, monday);

    try {
      await providerPage.locator("#cal-add-range").click();
      await expect(providerPage.locator("#cal-panel")).toBeVisible();
      await providerPage.locator("#sch-day").selectOption("1");

      const starts = providerPage.locator(".sch-start");
      const ends = providerPage.locator(".sch-end");
      await expect(starts).toHaveCount(mondayRows.length);

      const firstStart = await starts.nth(0).inputValue();
      const secondStart = await starts.nth(1).inputValue();

      // In-progress edit that must survive the deletion of another row.
      await ends.nth(0).fill("12:30");

      await providerPage.locator('.sch-remove[data-i="1"]').click();
      await expect(starts).toHaveCount(mondayRows.length - 1);
      await expect(starts.nth(0)).toHaveValue(firstStart);
      await expect(ends.nth(0)).toHaveValue("12:30");

      const remaining = await starts.evaluateAll((els) =>
        els.map((el) => (el as HTMLInputElement).value)
      );
      expect(remaining, "the clicked row must be gone").not.toContain(secondStart);

      await shootElement(providerPage, "#cal-panel", `${OUT}/hu12-range-removed.png`);

      await providerPage.locator("#sch-save").click();
      await expect(providerPage.locator("#sch-success")).toBeVisible();

      const after = await readSchedule();
      const mondayAfter = after.filter(
        (r: { idDiaSemana: number }) => r.idDiaSemana === 1
      );

      expect(mondayAfter).toHaveLength(mondayRows.length - 1);
      expect(
        mondayAfter.some(
          (r: { horaInicio: string; horaFin: string }) =>
            r.horaInicio.slice(0, 5) === firstStart && r.horaFin.slice(0, 5) === "12:30"
        ),
        "the surviving range keeps the unsaved edit"
      ).toBe(true);
      expect(
        mondayAfter.some(
          (r: { horaInicio: string }) => r.horaInicio.slice(0, 5) === secondStart
        ),
        "the removed range is not submitted"
      ).toBe(false);
    } finally {
      // Full replace again — restoring the original row set is the rollback.
      await request.post(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
        data: original.map(
          (r: { idDiaSemana: number; horaInicio: string; horaFin: string }) => ({
            idDiaSemana: r.idDiaSemana,
            horaInicio: r.horaInicio.slice(0, 5),
            horaFin: r.horaFin.slice(0, 5),
          })
        ),
      });
    }
  });

  test("removing the first range deletes index 0, not the last row", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const original = await (
      await request.get(`${API}/api/schedules/service/${OWNED_SERVICE_ID}`, {
        headers: auth(jwt),
      })
    ).json();
    const mondayRows = original.filter(
      (r: { idDiaSemana: number }) => r.idDiaSemana === 1
    );
    test.skip(
      mondayRows.length < 2,
      "Live schedule no longer has a Monday split shift to remove."
    );

    const monday = nextWeekdayOnOrAfter(1, 1);
    await gotoWeek(providerPage, monday);

    await providerPage.locator("#cal-add-range").click();
    await expect(providerPage.locator("#cal-panel")).toBeVisible();
    await providerPage.locator("#sch-day").selectOption("1");

    const starts = providerPage.locator(".sch-start");
    await expect(starts).toHaveCount(mondayRows.length);
    const secondStart = await starts.nth(1).inputValue();

    await providerPage.locator('.sch-remove[data-i="0"]').click();
    await expect(starts).toHaveCount(mondayRows.length - 1);
    await expect(starts.nth(0)).toHaveValue(secondStart);

    // UI-only assertion: close without saving so the shared schedule is intact.
    await providerPage.locator("#panel-close").click();
    await expect(providerPage.locator("#cal-panel")).toBeHidden();
  });

  test("never offers a service the signed-in provider does not own", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());

    const mine = await (
      await request.get(`${API}/api/services?providerId=18&size=100`)
    ).json();
    const foreign = await (
      await request.get(`${API}/api/services?size=100`)
    ).json().then((d: { content: { id: number }[] }) =>
      d.content.filter((s) => !mine.content.some((m: { id: number }) => m.id === s.id))
    );

    test.skip(
      foreign.length === 0 || mine.content.length === 0,
      "No foreign service available to assert against."
    );

    await providerPage.goto("/dashboard/agenda#calendar");
    await expect(providerPage.locator("#cal-service")).toBeVisible();
    await expect(providerPage.locator("#cal-service option")).not.toHaveCount(1);

    const values = await providerPage
      .locator("#cal-service option")
      .evaluateAll((els) => els.map((e) => e.getAttribute("value")));

    for (const s of foreign) {
      expect(values, `service ${s.id} must not be offered`).not.toContain(String(s.id));
    }
    for (const s of mine.content) {
      expect(values).toContain(String(s.id));
    }

    // The API is the authority on the same rule — the UI filter is cosmetic.
    for (const s of foreign) {
      const res = await request.get(`${API}/api/schedules/service/${s.id}`, {
        headers: auth(jwt),
      });
      expect(res.status(), `service ${s.id} must be 403 for this provider`).toBe(403);
    }
  });
});

/* ───────────────────────── HU-13 ───────────────────────── */

test.describe("HU-13 — spot blocks overlay the schedule grid", () => {
  /**
   * Regression: the DEFAULT view (current week, `weekStart = mondayOf(today)`)
   * failed to draw blocks that already existed when the page loaded. Every
   * other HU-13 test navigates via `gotoWeek`, so this one deliberately stays
   * on the freshly-loaded week and re-loads the page after creating the block.
   *
   * Today is always inside the current ISO week and always a legal block date
   * (the API rejects only past dates), so `toISO(new Date())` is the one date
   * guaranteed to sit in the current week on any run day.
   */
  test("a block inside the CURRENT week renders on the default view after reload", async ({
    request,
    providerPage,
  }) => {
    test.setTimeout(90000);
    const { jwt } = await loginViaApi(request, providerAccount());
    const fecha = toISO(new Date());
    const motivo = `HU13-CUR ${Date.now().toString().slice(-6)}`;

    const created = await (
      await request.post(`${API}/api/blocks/provider`, {
        headers: auth(jwt),
        data: { fecha, horaInicio: "10:00", horaFin: "12:00", motivo },
      })
    ).json();
    expect(created.idBloqueo).toBeTruthy();

    try {
      // Fresh load — the block pre-exists in the backend, exactly the reported
      // scenario. Do NOT navigate weeks: stay on the default current week.
      await providerPage.goto("/dashboard/agenda#calendar");
      await expect(providerPage.locator("#cal-service option")).not.toHaveCount(1);
      await providerPage.locator("#cal-service").selectOption(String(OWNED_SERVICE_ID));
      await expect(providerPage.locator("#cal-add-range")).toBeEnabled();
      await expect(providerPage.locator(".cal-column")).toHaveCount(7);

      // The column for today must exist and carry the striped overlay.
      const col = columnFor(providerPage, fecha);
      await expect(col).toHaveCount(1);
      await expect(col.locator(".cal-blocked")).toHaveCount(1);

      // The 45° stripe pattern must actually be applied (not a plain fill).
      const overlay = col.locator(".cal-blocked").first();
      const bg = await overlay.evaluate(
        (el) => getComputedStyle(el).backgroundImage
      );
      expect(bg).toContain("repeating-linear-gradient");

      // It must sit inside the column's vertical bounds.
      const box = await overlay.boundingBox();
      const colBox = await col.boundingBox();
      expect(box).toBeTruthy();
      expect(colBox).toBeTruthy();
      expect(box!.y).toBeGreaterThanOrEqual(colBox!.y - 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(
        colBox!.y + colBox!.height + 1
      );

      // The side-panel list must show the same block.
      await expect(
        providerPage.locator("#blocks-list").filter({ hasText: motivo })
      ).toHaveCount(1);

      await shootElement(providerPage, "#tab-calendar", `${OUT}/hu13-block-overlay-fixed.png`);
    } finally {
      await request.delete(`${API}/api/blocks/${created.idBloqueo}`, {
        headers: auth(jwt),
      });
    }
  });

  test("a FULL-DAY block in the current week shades the whole column", async ({
    request,
    providerPage,
  }) => {
    test.setTimeout(90000);
    const { jwt } = await loginViaApi(request, providerAccount());
    const fecha = toISO(new Date());
    const motivo = `HU13-CUR-FULL ${Date.now().toString().slice(-6)}`;

    const created = await (
      await request.post(`${API}/api/blocks/provider`, {
        headers: auth(jwt),
        data: { fecha, horaInicio: null, horaFin: null, motivo },
      })
    ).json();
    expect(created.idBloqueo).toBeTruthy();

    try {
      await providerPage.goto("/dashboard/agenda#calendar");
      await expect(providerPage.locator("#cal-service option")).not.toHaveCount(1);
      await providerPage.locator("#cal-service").selectOption(String(OWNED_SERVICE_ID));
      await expect(providerPage.locator("#cal-add-range")).toBeEnabled();

      const col = columnFor(providerPage, fecha);
      await expect(col).toHaveCount(1);
      await expect(col.locator(".cal-dayoff")).toHaveCount(1);
      await expect(col.locator(".cal-dayoff-badge")).toHaveText(/Day off/i);

      // Full-day overlay must span the entire column height (its own 1px
      // top/bottom border sits inside the box, so allow a 2px delta).
      const overlayBox = await col.locator(".cal-dayoff").first().boundingBox();
      const colBox = await col.boundingBox();
      expect(Math.abs(overlayBox!.height - colBox!.height)).toBeLessThanOrEqual(2);

      await shootElement(providerPage, "#tab-calendar", `${OUT}/hu13-block-full-day-current-week.png`);
    } finally {
      await request.delete(`${API}/api/blocks/${created.idBloqueo}`, {
        headers: auth(jwt),
      });
    }
  });

  test("a timed block splits the schedule and can be deleted again", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const motivo = `HU13 ${Date.now().toString().slice(-6)}`;
    // Tuesday: service 6 runs 09:00–15:00, so 11:00–13:00 splits it in three.
    const fecha = nextWeekdayOnOrAfter(2, 1);

    const before = await (
      await request.get(`${API}/api/blocks/provider`, { headers: auth(jwt) })
    ).json();

    await gotoWeek(providerPage, fecha);

    try {
      await providerPage.locator("#cal-add-block").click();
      await expect(providerPage.locator("#block-form")).toBeVisible();

      await providerPage.locator("#block-date").fill(fecha);
      await providerPage.locator("#block-start").fill("11:00");
      await providerPage.locator("#block-end").fill("13:00");
      await providerPage.locator("#block-reason").fill(motivo);
      await providerPage.locator("#block-submit").click();
      await expect(providerPage.locator("#block-success")).toBeVisible();

      // The API stored it …
      const stored = await (
        await request.get(`${API}/api/blocks/provider`, { headers: auth(jwt) })
      ).json();
      expect(stored.length).toBe(before.length + 1);
      const created = stored.find((b: { motivo: string }) => b.motivo === motivo);
      expect(created).toBeTruthy();
      expect(created.fecha).toBe(fecha);

      // … and the grid shows three pieces: active / striped / active.
      const col = columnFor(providerPage, fecha);
      await expect(col).toHaveCount(1);
      await expect(col.locator(".cal-blocked")).toHaveCount(1);
      await expect(col.locator(".cal-active")).toHaveCount(2);

      // The drawer is `fixed inset-y-0`, so its height follows the viewport.
      // Give it enough room that the success box and the submit button are
      // fully visible instead of clipped by the form's scroll container.
      const drawerViewport = providerPage.viewportSize()!;
      await providerPage.setViewportSize({ width: drawerViewport.width, height: 900 });
      await shootElement(providerPage, "#cal-panel", `${OUT}/hu13-blocks.png`);
      await providerPage.setViewportSize(drawerViewport);

      // Delete straight from the side panel list.
      const row = providerPage
        .locator("#blocks-list > div")
        .filter({ hasText: motivo });
      await expect(row).toHaveCount(1);
      await row.locator(".block-delete").click();

      await expect(providerPage.locator("#blocks-list")).not.toContainText(motivo);
      const afterDelete = await (
        await request.get(`${API}/api/blocks/provider`, { headers: auth(jwt) })
      ).json();
      expect(afterDelete.some((b: { motivo: string }) => b.motivo === motivo)).toBe(false);

      // The overlay is gone from the grid too.
      await expect(col.locator(".cal-blocked")).toHaveCount(0);
      await expect(col.locator(".cal-active")).toHaveCount(1);
    } finally {
      const remaining = await (
        await request.get(`${API}/api/blocks/provider`, { headers: auth(jwt) })
      ).json();
      for (const b of remaining) {
        if (b.motivo === motivo) {
          await request.delete(`${API}/api/blocks/${b.idBloqueo}`, {
            headers: auth(jwt),
          });
        }
      }
    }
  });

  test("a full-day block shades the whole column with a day-off badge", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const motivo = `HU13全天 ${Date.now().toString().slice(-6)}`;
    const fecha = nextWeekdayOnOrAfter(3, 2);

    await gotoWeek(providerPage, fecha);

    try {
      await providerPage.locator("#cal-add-block").click();
      await providerPage.locator("#block-date").fill(fecha);
      // Leave From/To empty → full-day block.
      await providerPage.locator("#block-reason").fill(motivo);
      await providerPage.locator("#block-submit").click();
      await expect(providerPage.locator("#block-success")).toBeVisible();

      const col = columnFor(providerPage, fecha);
      await expect(col.locator(".cal-dayoff")).toHaveCount(1);
      await expect(col.locator(".cal-dayoff-badge")).toHaveText(/Day off/i);
      // Full-day shading overrides the working windows underneath.
      await expect(col.locator(".cal-active")).toHaveCount(0);
    } finally {
      const remaining = await (
        await request.get(`${API}/api/blocks/provider`, { headers: auth(jwt) })
      ).json();
      for (const b of remaining) {
        if (b.motivo === motivo) {
          await request.delete(`${API}/api/blocks/${b.idBloqueo}`, {
            headers: auth(jwt),
          });
        }
      }
    }
  });

  test("validates locally and defers the past-date rule to the API", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());

    await providerPage.goto("/dashboard/agenda#calendar");
    await expect(providerPage.locator("#cal-service")).toBeVisible();
    await providerPage.locator("#cal-add-block").click();

    // Lone start time → both-or-neither.
    await providerPage.locator("#block-date").fill(nextWeekdayOnOrAfter(4, 3));
    await providerPage.locator("#block-start").fill("10:00");
    await providerPage.locator("#block-reason").fill("validation probe");
    await providerPage.locator("#block-submit").click();
    await expect(providerPage.locator("#block-error")).toContainText(/start and end/i);

    // The API, not the UI, owns the past-date rule.
    const res = await request.post(`${API}/api/blocks/provider`, {
      headers: auth(jwt),
      data: {
        fecha: "2020-01-01",
        motivo: "past-date probe",
      },
    });
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
  });
});

/* ───────────────────────── HU-14 ───────────────────────── */

test.describe("HU-14 — provider reservations render real statuses", () => {
  test("shows API statuses read-only (no confirm action exists)", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());
    const data = await (
      await request.get(`${API}/api/reservations/provider?page=0&size=10`, {
        headers: auth(jwt),
      })
    ).json();

    await providerPage.goto("/dashboard/agenda#reservations");
    await expect(providerPage.locator("#tab-reservations")).toBeVisible();
    await expect(providerPage.locator("#loading")).toBeHidden();

    if (data.content.length > 0) {
      await expect(providerPage.locator("#reservations-table-body tr")).toHaveCount(
        data.content.length
      );

      // Every row the API returned is rendered, with its own estado.
      const rendered = await providerPage
        .locator("#reservations-table-body tr")
        .evaluateAll((rows) =>
          rows.map((r) => r.querySelector("[data-estado]")?.getAttribute("data-estado"))
        );

      expect(rendered).toEqual(data.content.map((r: { estado: string }) => r.estado));

      // EstadoReserva only defines ACTIVA/CANCELADA/COMPLETADA.
      const allowed = new Set(["ACTIVA", "CANCELADA", "COMPLETADA"]);
      for (const estado of rendered) {
        expect(allowed.has(estado || ""), `unexpected estado "${estado}"`).toBe(true);
      }
    }

    // No state-changing control is offered — the backend has no such endpoint.
    await expect(
      providerPage.locator(
        '#tab-reservations button:has-text("Confirm"), #tab-reservations button:has-text("Cancel")'
      )
    ).toHaveCount(0);

    await shootElement(providerPage, "#tab-reservations", `${OUT}/hu14-reservations.png`);
  });

  test("PATCH /services/{id}/inactivate is one-way and ownership-guarded", async ({
    request,
    providerPage,
  }) => {
    const { jwt } = await loginViaApi(request, providerAccount());

    // Ownership: provider 18 cannot inactivate provider 19's service. This is
    // a read-only probe — no fixture service can be created, because the
    // `recursos` table the payload references is not exposed by any endpoint.
    const foreign = await request.patch(
      `${API}/api/services/${FOREIGN_SERVICE_ID}/inactivate`,
      { headers: auth(jwt) }
    );
    expect(foreign.status()).toBe(403);

    // The endpoint has no counterpart for re-activation, so the UI must offer
    // "Inactivate" only on active services and never a fake "Activate".
    await providerPage.goto("/dashboard/servicios");
    await expect(providerPage.locator("#services-content")).toBeVisible();
    await expect(providerPage.locator("#services-table-body tr")).not.toHaveCount(0);

    const toggles = await providerPage.locator("#services-table-body .toggle-btn").count();
    const rows = await providerPage.locator("#services-table-body tr").count();
    const activeBadges = await providerPage
      .locator("#services-table-body tr")
      .filter({ hasText: "Active" })
      .count();

    expect(toggles).toBe(activeBadges);
    expect(toggles).toBeLessThanOrEqual(rows);

    // Any "Activate" control is rendered disabled, with no click handler wired.
    // Anchored regex — a plain substring match would also catch "Inactivate".
    const activateButtons = providerPage
      .locator("#services-table-body button")
      .filter({ hasText: /^Activate$/ });
    expect(await activateButtons.count()).toBe(rows - activeBadges);
    for (const btn of await activateButtons.all()) {
      await expect(btn).toBeDisabled();
    }
  });
});

/* ───────────────────────── HU-10 ───────────────────────── */

test.describe("HU-10 — client booking posts for real", () => {
  test("live availability grid submits fecha + fechaInicio", async ({
    request,
    clientPage,
  }) => {
    const client = await loginViaApi(request, clientAccount());
    const provider = await loginViaApi(request, providerAccount());

    // Provider-only endpoint — the client jwt is rejected, so read the
    // baseline with the provider's session to prove the row was added.
    const countReservations = async () => {
      const res = await request.get(`${API}/api/reservations/provider?page=0&size=100`, {
        headers: auth(provider.jwt),
      });
      return res.ok() ? (await res.json()).totalElements : null;
    };

    const slot = await findFreeSlot(request, client.jwt, OWNED_SERVICE_ID);
    test.skip(!slot, "No free slot for the owned service in the available scan window.");

    const before = await countReservations();

    await clientPage.goto("/");
    await expect(clientPage.locator("#services-grid .detail-target")).not.toHaveCount(0);

    const card = clientPage
      .locator("#services-grid .detail-target")
      .filter({ hasText: "Lavado de Tapiceria" })
      .first();
    test.skip((await card.count()) === 0, "Lavado de Tapiceria is not in the catalog.");

    await card.click();
    await expect(clientPage.locator("#booking-panel")).toBeVisible();

    // HU-14 now comes from GET /api/availability, so the old "indicative only"
    // fallback copy must be gone.
    await expect(clientPage.locator("#booking-slots-group")).not.toContainText(
      /indicative only/i
    );

    await clientPage.locator("#booking-date").fill(slot!.fecha);
    const chip = clientPage.locator(`#booking-slots .slot-btn[data-hora="${slot!.hora}"]`);
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(clientPage.locator("#booking-slot")).toHaveValue(slot!.hora);

    const [response] = await Promise.all([
      clientPage.waitForResponse(
        (r) => r.url().includes("/api/reservations") && r.request().method() === "POST"
      ),
      // The Astro dev toolbar is pinned to the document bottom in dev mode
      // and swallows pointer events on the last control. Production has no
      // toolbar, so this is purely a dev-server artifact.
      clientPage.locator("#booking-submit").click({ force: true }),
    ]);

    // Contract assertion: the payload must carry both the date and the time.
    expect(response.request().postDataJSON()).toMatchObject({
      idServicio: OWNED_SERVICE_ID,
      fecha: slot!.fecha,
      fechaInicio: slot!.hora,
    });
    expect(response.status()).toBeLessThan(300);
    expect(client.idUsuario).toBeGreaterThan(0);

    // The grid refreshes from the API: the booked slot is no longer selectable.
    await expect(
      clientPage.locator(`#booking-slots [data-hora="${slot!.hora}"]`)
    ).toBeDisabled();

    // Irreversible: the backend exposes no cancel/delete, so this booking
    // stays on the shared dev account by design.
    if (before !== null) {
      await expect
        .poll(async () => await countReservations(), { timeout: 10000 })
        .toBe(before + 1);
    }
  });
});
