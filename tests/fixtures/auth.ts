import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

/**
 * tests/fixtures/auth.ts — authenticated Playwright fixtures (HU-02).
 *
 * Playwright does not auto-load `.env.test`, so `playwright.config.ts` calls
 * `process.loadEnvFile()` at startup. This module reads the credentials from
 * the environment (never hardcodes them) and builds an authenticated page by:
 *
 *   1. POSTing to the real backend `/api/auth/login`
 *   2. seeding `localStorage.jwt` + `localStorage.user` the same way
 *      `login.astro` does, via `addInitScript` (so the session exists before
 *      any page script runs)
 *
 * Swap the seeded session for `storageState` once the API exposes cookies.
 */

const API_BASE_URL = process.env.PUBLIC_API_URL || "http://localhost:8080";

export interface TestAccount {
  email: string;
  password: string;
}

export interface AuthSession {
  jwt: string;
  idUsuario: number;
  nombre: string;
  correo: string;
  rol: string;
}

/** Placeholder-friendly env accessor with a clear failure message. */
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required env var "${name}". Copy .env.test.example to .env.test and fill in the test credentials.`
    );
  }
  return value;
}

/** One Client account, read from TEST_CLIENT_*. */
export function clientAccount(): TestAccount {
  return {
    email: requireEnv("TEST_CLIENT_EMAIL"),
    password: requireEnv("TEST_CLIENT_PASSWORD"),
  };
}

/** One Provider account, read from TEST_PROVIDER_*. */
export function providerAccount(): TestAccount {
  return {
    email: requireEnv("TEST_PROVIDER_EMAIL"),
    password: requireEnv("TEST_PROVIDER_PASSWORD"),
  };
}

/** Exchanges credentials for a JWT against the real backend. */
export async function loginViaApi(
  request: APIRequestContext,
  account: TestAccount
): Promise<AuthSession> {
  const response = await request.post(`${API_BASE_URL}/api/auth/login`, {
    data: { correo: account.email, password: account.password },
  });

  if (!response.ok()) {
    throw new Error(
      `Login failed for ${account.email} (HTTP ${response.status()}): ${await response.text()}`
    );
  }

  const body = (await response.json()) as AuthSession;
  if (!body.jwt) {
    throw new Error(`Login response for ${account.email} did not include a jwt.`);
  }
  return body;
}

/** Mirrors the localStorage writes performed by login.astro. */
export async function seedSession(page: Page, session: AuthSession): Promise<void> {
  await page.addInitScript((s) => {
    localStorage.setItem("jwt", s.jwt);
    localStorage.setItem(
      "user",
      JSON.stringify({
        id: s.idUsuario,
        nombre: s.nombre,
        correo: s.correo,
        rol: s.rol,
      })
    );
  }, session);
}

export const test = base.extend<{ providerPage: Page; clientPage: Page }>({
  providerPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const session = await loginViaApi(context.request, providerAccount());
      await seedSession(page, session);
      await use(page);
    } finally {
      await context.close();
    }
  },

  clientPage: async ({ browser }, use) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const session = await loginViaApi(context.request, clientAccount());
      await seedSession(page, session);
      await use(page);
    } finally {
      await context.close();
    }
  },
});

export { expect };
