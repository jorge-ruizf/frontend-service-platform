import { test, expect } from "../fixtures/auth";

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

    await providerPage.screenshot({ path: `${OUT}/onboarding-centered.png`, fullPage: true });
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

    await providerPage.screenshot({ path: `${OUT}/select-open.png`, fullPage: false });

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

    await providerPage.screenshot({ path: `${OUT}/perfil-centered.png`, fullPage: true });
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
});
