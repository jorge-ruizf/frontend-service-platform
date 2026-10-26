import { test, expect, clientAccount, loginViaApi } from "../fixtures/auth";
import { findFreeSlot } from "../fixtures/slots";
import { shoot, shootElement } from "../fixtures/screenshots";

/**
 * UI layout + select accessibility regression (see AGENTS.md).
 *
 * Verifies that:
 *   1. Form cards are centered and fill the container (LiquidGlass is
 *      autoSize={false} → block/w-full, not fit-content/inline-block).
 *   2. Every <select> paints dark, readable options — the OS popup must never
 *      show white-on-white text on the dark glass theme.
 */

const OUT = "test-results";

/** Computed background/text colour of a rendered <option>. */
async function optionColors(page: import("@playwright/test").Page, selector: string) {
  return page.$eval(selector, (el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color };
  });
}

/** #12132a / #ffffff — the documented dark option palette. */
const DARK_OPTION_BG = "rgb(18, 19, 42)";
const LIGHT_OPTION_TEXT = "rgb(255, 255, 255)";

test.describe("UI: layout & select accessibility", () => {
  test("onboarding card is centered and fills its container", async ({ providerPage }) => {
    await providerPage.goto("/dashboard/onboarding");
    await expect(providerPage.locator("#onboarding-content")).toBeVisible();

    const viewport = providerPage.viewportSize()!;
    const card = await providerPage
      .locator("#onboarding-content liquid-glass")
      .first()
      .boundingBox();
    expect(card).not.toBeNull();

    // Centered: card midpoint within 2px of the viewport midpoint.
    const cardCenter = card!.x + card!.width / 2;
    expect(Math.abs(cardCenter - viewport.width / 2)).toBeLessThan(2);

    // Full width of the max-w-2xl container (672px) minus the px-6 gutters.
    expect(card!.width).toBeGreaterThanOrEqual(600);
    expect(card!.width).toBeLessThanOrEqual(640);

    await shootElement(providerPage, "#onboarding-content", `${OUT}/onboarding-centered.png`);
  });

  test("provider-type select renders dark, readable options", async ({ providerPage }) => {
    await providerPage.goto("/dashboard/onboarding");
    await expect(providerPage.locator("#ob-provider-type")).toBeVisible();

    // Programmatic contrast check (regression guard — the popup is OS-drawn).
    const colors = await optionColors(providerPage, "#ob-provider-type option:nth-child(2)");
    expect(colors.bg).toBe(DARK_OPTION_BG);
    expect(colors.color).toBe(LIGHT_OPTION_TEXT);

    // Force the select into listbox rendering so the option styling is
    // actually captured in a screenshot (native popups aren't screenshot-able
    // in headless Chromium).
    await providerPage.$eval("#ob-provider-type", (el) => {
      el.setAttribute("size", "6");
      el.setAttribute("id", "ob-provider-type-peek");
    });
    await providerPage.locator("#ob-provider-type-peek").scrollIntoViewIfNeeded();

    await shoot(providerPage, `${OUT}/select-open.png`, false);

    // Restore the closed state for the rest of the suite.
    await providerPage.$eval("#ob-provider-type-peek", (el) => {
      el.removeAttribute("size");
      el.setAttribute("id", "ob-provider-type");
    });
  });

  test("profile cards share one centered width and all selects are readable", async ({
    providerPage,
  }) => {
    await providerPage.goto("/dashboard/perfil");
    await expect(providerPage.locator("#profile-content")).toBeVisible();
    await expect(providerPage.locator("#provider-card")).toBeVisible();

    const viewport = providerPage.viewportSize()!;
    const personal = await providerPage
      .locator("#personal-form")
      .locator("xpath=ancestor::liquid-glass[1]")
      .boundingBox();
    const provider = await providerPage
      .locator("#provider-form")
      .locator("xpath=ancestor::liquid-glass[1]")
      .boundingBox();

    expect(personal).not.toBeNull();
    expect(provider).not.toBeNull();

    // Both cards: same width, same left edge, centered on the viewport.
    expect(Math.abs(personal!.width - provider!.width)).toBeLessThan(2);
    expect(Math.abs(personal!.x - provider!.x)).toBeLessThan(2);
    const cardCenter = personal!.x + personal!.width / 2;
    expect(Math.abs(cardCenter - viewport.width / 2)).toBeLessThan(2);

    // All three card headings share one left edge. liquid-glass's .content
    // sets text-align:center, which used to push "Personal Information" to
    // the middle while the other two sat left.
    const headingXs = (
      await Promise.all(
        ["#card-title-personal", "#card-title-provider", "#card-title-danger"].map(
          async (id) => (await providerPage.locator(id).boundingBox())!.x
        )
      )
    ).map((x) => Math.round(x));
    expect(
      Math.max(...headingXs) - Math.min(...headingXs),
      `heading x positions should match, got ${headingXs.join(", ")}`
    ).toBeLessThan(2);

    // Every select on the page must use the dark option palette.
    for (const id of ["#pf-doc-type", "#pf-city", "#pp-provider-type"]) {
      await expect(providerPage.locator(id)).toBeVisible();
      const colors = await optionColors(providerPage, `${id} option:nth-child(2)`);
      expect(colors.bg, `${id} option background`).toBe(DARK_OPTION_BG);
      expect(colors.color, `${id} option text`).toBe(LIGHT_OPTION_TEXT);
    }

    await shootElement(providerPage, "#profile-content", `${OUT}/perfil-centered.png`);
  });

  test("register form selects are readable too", async ({ page }) => {
    await page.goto("/register");
    await expect(page.locator("#register-role")).toBeVisible();

    for (const id of ["#register-role", "#register-doc-type", "#register-city", "#register-provider-type"]) {
      const colors = await optionColors(page, `${id} option:nth-child(2)`);
      expect(colors.bg, `${id} option background`).toBe(DARK_OPTION_BG);
      expect(colors.color, `${id} option text`).toBe(LIGHT_OPTION_TEXT);
    }
  });

  test("calendar grid keeps seven equal glass columns", async ({ providerPage }) => {
    await providerPage.goto("/dashboard/agenda#calendar");
    await expect(providerPage.locator("#cal-service")).toBeVisible();
    await expect(providerPage.locator("#cal-service option")).not.toHaveCount(1);
    await providerPage.locator("#cal-service").selectOption("6");
    await expect(providerPage.locator("#cal-add-range")).toBeEnabled();

    const columns = providerPage.locator(".cal-column");
    await expect(columns).toHaveCount(7);

    const boxes = await columns.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, width: r.width };
      })
    );
    const widths = boxes.map((b) => Math.round(b.width));
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
    const gaps = boxes
      .slice(1)
      .map((b, i) => Math.round(b.x - (boxes[i].x + boxes[i].width)));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(2);

    await shootElement(providerPage, "#tab-calendar", `${OUT}/calendar-grid.png`);
  });

  test("client catalog cards keep equal width and height with Book buttons", async ({
    clientPage,
  }) => {
    await clientPage.goto("/");
    await expect(clientPage.locator("#loading")).toBeHidden();
    await expect(clientPage.locator("#services-grid .detail-target")).not.toHaveCount(0);

    const cards = clientPage.locator("#services-grid .detail-target");
    const cardCount = await cards.count();
    await expect(clientPage.locator("#services-grid .book-btn")).toHaveCount(cardCount);

    // Inspect the visible glass surfaces, not just the grid cells: the shadow
    // .glass-box must fill the stretched card, otherwise the Book button makes
    // shorter cards end early.
    const surfaces = await clientPage
      .locator("#services-grid liquid-glass")
      .evaluateAll((els) =>
        els.map((el) => {
          const box = (el.shadowRoot as ShadowRoot).querySelector(".glass-box")!;
          const rect = box.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        })
      );

    const widths = surfaces.map((b) => Math.round(b.width));
    const heights = surfaces.map((b) => Math.round(b.height));

    expect(
      Math.max(...widths) - Math.min(...widths),
      `card widths should match, got ${widths.join(", ")}`
    ).toBeLessThanOrEqual(2);
    expect(
      Math.max(...heights) - Math.min(...heights),
      `card heights should match, got ${heights.join(", ")}`
    ).toBeLessThanOrEqual(2);

    await shootElement(
      clientPage,
      "#services-grid",
      `${OUT}/catalog-client-cards.png`
    );
  });

  test("booking panel renders live slots inside the centered glass card", async ({
    request,
    clientPage,
  }) => {
    const client = await loginViaApi(request, clientAccount());
    const slot = await findFreeSlot(request, client.jwt, 6);
    test.skip(!slot, "No free slot available to screenshot.");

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
          r.url().includes(encodeURIComponent(slot!.fecha))
      ),
      clientPage.locator("#booking-date").fill(slot!.fecha),
    ]);
    const body = (await availabilityResponse.json()) as {
      slots: { horaInicio: string; horaFin: string }[];
    };

    await expect(
      clientPage.locator(`#booking-slots .slot-btn[data-hora="${slot!.hora}"]`)
    ).toBeVisible();

    // 1:1 mapping: one chip per server slot, labelled with the real range.
    await expect(clientPage.locator("#booking-slots [data-hora]")).toHaveCount(
      body.slots.length
    );
    const first = body.slots[0];
    await expect(
      clientPage.locator(
        `#booking-slots [data-hora="${first.horaInicio.slice(0, 5)}"]`
      )
    ).toHaveText(
      `${first.horaInicio.slice(0, 5)} – ${first.horaFin.slice(0, 5)}`
    );

    // No client-side duration/session disclaimers remain.
    await expect(clientPage.locator("#booking-duration-note")).toHaveCount(0);
    await expect(clientPage.getByText(/30-minute slots/i)).toHaveCount(0);

    // Drop focus/selection so the date input is not captured mid-edit.
    await clientPage.locator("#booking-date").blur();

    const viewport = clientPage.viewportSize()!;
    const panelBox = await clientPage
      .locator("#booking-panel liquid-glass")
      .first()
      .boundingBox();
    expect(panelBox).not.toBeNull();
    const center = panelBox!.x + panelBox!.width / 2;
    expect(Math.abs(center - viewport.width / 2)).toBeLessThan(2);

    // Capture the whole panel as an element: full-page mode repeats the fixed
    // Navbar while stitching, and a viewport capture cuts the card in half.
    await shootElement(clientPage, "#booking-panel", `${OUT}/booking-availability.png`);
  });
});
