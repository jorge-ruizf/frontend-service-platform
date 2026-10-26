import type { Page } from "@playwright/test";

/**
 * tests/fixtures/screenshots.ts — stable Playwright captures.
 *
 * Two dev-only artifacts are hidden before every capture:
 *   - `astro-dev-toolbar`, pinned over the page;
 *   - the fixed `nav`, which the LiquidGlass backdrop samples and ghosts into
 *     tall cards.
 *
 * Pages hydrate their data after the initial paint (form values, status
 * banners), which can shift the layout and leave ghosted text if a frame is
 * captured mid-update. `prepare()` therefore waits for the network to settle
 * and re-checks the element size until it stops changing.
 */

const PREPARE_CSS = `
  astro-dev-toolbar { display: none !important; }
  /* The fixed Navbar is sampled by the LiquidGlass backdrop and ghosts into
     tall cards during element/full-page captures. It is not part of the card
     under review, so hide it. */
  nav.fixed { display: none !important; }
`;

async function prepare(page: Page): Promise<void> {
  await page.addStyleTag({ content: PREPARE_CSS });
  // Hydration fetches (profile, services, availability) finish after the first
  // paint; wait for them so the captured layout is the final one.
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(250);
}

/**
 * Bounding box that stops changing. Returns the first box that is identical
 * across two consecutive checks, so a banner appearing mid-capture cannot
 * shift the card out of the crop.
 */
async function stableBox(page: Page, selector: string) {
  let prev = await page.locator(selector).boundingBox();
  if (!prev) throw new Error(`shootElement: no bounding box for ${selector}`);

  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(150);
    const next = await page.locator(selector).boundingBox();
    if (!next) throw new Error(`shootElement: no bounding box for ${selector}`);

    const stable =
      Math.abs(next.y - prev.y) < 0.5 &&
      Math.abs(next.width - prev.width) < 0.5 &&
      Math.abs(next.height - prev.height) < 0.5;

    prev = next;
    if (stable) return next;
  }

  return prev;
}

/** Hide dev chrome, then capture the page (viewport or full page). */
export async function shoot(
  page: Page,
  path: string,
  fullPage = true
): Promise<void> {
  await prepare(page);
  await page.screenshot({ path, fullPage });
}

/**
 * Capture a single element (e.g. a tall card) without the clipping that
 * `locator.screenshot()` produces when the element is taller than the viewport
 * or the page is scrolled.
 *
 * The page is scrolled to the top and the viewport is grown just enough to fit
 * the element, then the screenshot is clipped to the element's box. The
 * original viewport is restored afterwards so the rest of the test is
 * unaffected.
 */
export async function shootElement(
  page: Page,
  selector: string,
  path: string
): Promise<void> {
  await prepare(page);

  const original = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);

  let box = await stableBox(page, selector);

  // A little breathing room so the card's rounded border and the surrounding
  // page are visible instead of the element touching the image edge.
  const pad = 16;
  const needed = Math.ceil(box.y + box.height + pad + 24);
  if (needed > original.height) {
    await page.setViewportSize({
      width: original.width,
      height: Math.min(needed, 6000),
    });
    box = await stableBox(page, selector);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);

  const vp = page.viewportSize() ?? original;
  const clipX = Math.max(0, box.x - pad);
  const clipY = Math.max(0, box.y - pad);

  await page.screenshot({
    path,
    clip: {
      x: clipX,
      y: clipY,
      width: Math.min(box.width + pad * 2, vp.width - clipX),
      height: Math.min(box.height + pad * 2, vp.height - clipY),
    },
  });

  await page.setViewportSize(original);
}
