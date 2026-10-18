/**
 * storage.ts
 * Typed localStorage primitives + session helpers shared by every page
 * script. All mock-backed modules (profile, schedule, reservations,
 * categories, services) persist through readJSON/writeJSON so a future
 * swap to real REST endpoints only touches the service layer.
 */

export const STORAGE_KEYS = {
  // Session keys keep the legacy literals written by login.astro and read
  // by every existing page script — do not rename.
  jwt: "jwt",
  user: "user",
  // Mock-data keys are namespaced under sp:*
  profile: "sp:profile",
  providerProfile: "sp:provider-profile",
  schedule: "sp:schedule",
  blocks: "sp:blocks",
  reservas: "sp:reservas",
  categories: "sp:categories",
  servicesMeta: "sp:services-meta",
  deactivated: "sp:deactivated",
} as const;

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded / private mode — mock state silently degrades.
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export interface SessionUser {
  id: number;
  nombre: string;
  correo: string;
  rol: string;
}

/**
 * Session shape written by login.astro:
 * localStorage.user = { id, nombre, correo, rol }.
 */
export function currentUser(): SessionUser | null {
  const raw = localStorage.getItem(STORAGE_KEYS.user);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionUser>;
    if (typeof parsed?.id !== "number" || !parsed.rol) return null;
    return {
      id: parsed.id,
      nombre: parsed.nombre || "",
      correo: parsed.correo || "",
      rol: parsed.rol,
    };
  } catch {
    return null;
  }
}

export function currentToken(): string | null {
  return localStorage.getItem(STORAGE_KEYS.jwt);
}

/** Single source of truth for the role checks duplicated across pages. */
export function isProvider(): boolean {
  const rol = currentUser()?.rol || "";
  return rol === "Proveedor de Servicios" || rol === "PROVEEDOR";
}

export function isClient(): boolean {
  const rol = currentUser()?.rol || "";
  return rol === "Cliente" || rol === "CLIENTE";
}

export function isLoggedIn(): boolean {
  return currentUser() !== null && currentToken() !== null;
}

/** Shared logout: wipes session keys (mock profile data is kept). */
export function clearSession(): void {
  removeKey(STORAGE_KEYS.jwt);
  removeKey(STORAGE_KEYS.user);
}
