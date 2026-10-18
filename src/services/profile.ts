/**
 * profile.ts — user profile + provider onboarding + account deactivation.
 *
 * HU-02: provider onboarding is backed by the real REST API
 * (`PUT /api/users/me/provider-onboarding` + `GET /api/users/me`). Every
 * successful call mirrors the returned `UserProfileResponse` into the
 * localStorage caches, so the synchronous `getOnboardingStatus()` gate used by
 * Navbar / login / dashboard pages keeps working unchanged.
 *
 * Field mapping to the backend (it stores no `especialidad`/`fotoUrl` column):
 *   especialidad (free text) → idTipoProveedor (catalog id)
 *   descripcion              → notasEspeciales
 *   fotoUrl                  → removed (no backend column yet)
 */
import {
  STORAGE_KEYS,
  readJSON,
  writeJSON,
  currentUser,
  isProvider,
  currentToken,
} from "./storage";
import { getMe, onboardProvider, updateMe } from "./user";
import type {
  ProfileUpdateRequest,
  ProviderOnboardingRequest,
  UserProfileResponse,
} from "./types/api";
import {
  listLocalReservas,
  getProviderReservations,
  type LocalReserva,
} from "./reservations";
import { todayISO } from "../utils/dates";

export interface UserProfile {
  idUsuario: number;
  nombre: string;
  apellido?: string;
  /** Identity field — read-only in the UI. */
  correo: string;
  telefono?: string;
  numeroDocumento?: string;
  idTipoDocumento?: number;
  idCiudad?: number;
  estadoCuenta: "ACTIVA" | "INACTIVA";
  notasEspeciales?: string | null;
}

/** Fields persisted by PUT /api/users/me/provider-onboarding. */
export interface ProviderProfile {
  idUsuario: number;
  /** Specialty as stored by the API: a numeric catalog id (HU-02). */
  idTipoProveedor?: number;
  /** Mirrors UserProfile.telefono so the onboarding gate sees one value. */
  telefono?: string;
  /** API field `notasEspeciales` — shown as "special notes" in the form. */
  notasEspeciales?: string;
}

/** Reasons a provider is not yet onboarded. */
export type OnboardingGap = "especialidad" | "telefono";

export interface OnboardingStatus {
  complete: boolean;
  missing: OnboardingGap[];
}

/** Payload accepted by the onboarding API (see `user.onboardProvider`). */
export interface ProviderOnboardingPayload {
  idTipoProveedor: number;
  telefono?: string;
  notasEspeciales?: string;
}

/**
 * HU-05 — body of PUT /api/users/me. Every field is optional: the backend
 * performs a partial update, writing only non-null values, so omitted fields
 * keep their existing data.
 */
export interface ProfileUpdatePayload {
  nombre?: string;
  apellido?: string;
  telefono?: string;
  idCiudad?: number;
  idTipoDocumento?: number;
  numeroDocumento?: string;
  notasEspeciales?: string;
}

function seedProfile(): UserProfile | null {
  const user = currentUser();
  if (!user) return null;
  const profile: UserProfile = {
    idUsuario: user.id,
    nombre: user.nombre,
    correo: user.correo,
    estadoCuenta: "ACTIVA",
    notasEspeciales: null,
  };
  writeJSON(STORAGE_KEYS.profile, profile);
  return profile;
}

export function getProfile(): UserProfile | null {
  const user = currentUser();
  if (!user) return null;
  const stored = readJSON<UserProfile | null>(STORAGE_KEYS.profile, null);
  if (stored && stored.idUsuario === user.id) return stored;
  return seedProfile();
}

export function updateProfile(patch: Partial<UserProfile>): UserProfile {
  const current = getProfile();
  if (!current) throw new Error("No active session");
  const next: UserProfile = { ...current, ...patch, idUsuario: current.idUsuario };
  // correo is immutable this sprint (identity field).
  next.correo = current.correo;
  writeJSON(STORAGE_KEYS.profile, next);

  // Keep the Navbar display name in sync.
  const user = currentUser();
  if (user && patch.nombre !== undefined && patch.nombre !== user.nombre) {
    user.nombre = patch.nombre;
    writeJSON(STORAGE_KEYS.user, user);
  }
  return next;
}

/** Local provider cache. Trusted only when it belongs to the session user. */
export function getProviderProfile(): ProviderProfile {
  const user = currentUser();
  if (!user) throw new Error("No active session");
  const stored = readJSON<ProviderProfile | null>(STORAGE_KEYS.providerProfile, null);
  if (stored && stored.idUsuario === user.id) return stored;
  const fresh: ProviderProfile = { idUsuario: user.id };
  writeJSON(STORAGE_KEYS.providerProfile, fresh);
  return fresh;
}

/**
 * Maps an API `UserProfileResponse` into the local profile + provider
 * caches. Called after every successful read/write (HU-02 and HU-05) so the
 * synchronous gate and the form prefills always reflect server state.
 */
export function applyProfileResponse(remote: UserProfileResponse): ProviderProfile {
  const user = currentUser();
  if (!user) throw new Error("No active session");
  const id = remote.idUsuario ?? user.id;

  writeJSON<UserProfile>(STORAGE_KEYS.profile, {
    idUsuario: id,
    nombre: remote.nombre ?? "",
    apellido: remote.apellido ?? "",
    correo: remote.correo ?? "",
    telefono: remote.telefono ?? "",
    numeroDocumento: remote.numeroDocumento ?? "",
    idTipoDocumento: remote.idTipoDocumento,
    idCiudad: remote.idCiudad,
    estadoCuenta: (remote.estadoCuenta as UserProfile["estadoCuenta"]) || "ACTIVA",
    notasEspeciales: remote.notasEspeciales ?? null,
  });

  const provider: ProviderProfile = {
    idUsuario: id,
    idTipoProveedor: remote.idTipoProveedor ?? undefined,
    telefono: remote.telefono ?? "",
    notasEspeciales: remote.notasEspeciales ?? "",
  };
  writeJSON(STORAGE_KEYS.providerProfile, provider);
  return provider;
}

/**
 * HU-02 — loads GET /api/users/me and refreshes the local caches. Call it once
 * after login (and on the onboarding view) so `getOnboardingStatus()` reports
 * the real onboarding state instead of a stale local one.
 */
export async function hydrateProviderProfile(
  token: string | null = currentToken()
): Promise<ProviderProfile> {
  const user = currentUser();
  if (!user) throw new Error("No active session");
  if (!token) throw new Error("Missing auth token");

  const remote = await getMe(token);
  return applyProfileResponse(remote);
}

/**
 * HU-05 — persists the personal-information form through PUT /api/users/me.
 *
 * The backend performs a partial update: it writes only non-null values, so
 * any field omitted from the body keeps its stored data. Two rules follow:
 *
 *   • Text fields (apellido, telefono, numeroDocumento, ...) are sent as the
 *     user left them — clearing one clears it server side, which is what a
 *     form should do. Leaving it untouched keeps it, because the form was
 *     prefilled from GET /api/users/me.
 *   • Catalog selects (idCiudad, idTipoDocumento) send `undefined` when the
 *     user picks "— Select —". The backend ignores nulls, so those cannot be
 *     cleared through this endpoint and keep their previous value.
 *
 * `nombre` is the only field the backend rejects when empty.
 */
export async function updateMyProfile(
  payload: ProfileUpdatePayload
): Promise<UserProfile> {
  const token = currentToken();
  if (!token) throw new Error("Missing auth token");

  const body: ProfileUpdatePayload = {};
  if (payload.nombre !== undefined) body.nombre = payload.nombre.trim();
  if (payload.apellido !== undefined) body.apellido = payload.apellido.trim();
  if (payload.telefono !== undefined) body.telefono = payload.telefono.trim();
  if (payload.numeroDocumento !== undefined) {
    body.numeroDocumento = payload.numeroDocumento.trim();
  }
  if (payload.notasEspeciales !== undefined) {
    body.notasEspeciales = payload.notasEspeciales.trim();
  }
  // Catalog ids: keep only real selections ("" → undefined → untouched).
  if (payload.idCiudad !== undefined) body.idCiudad = payload.idCiudad;
  if (payload.idTipoDocumento !== undefined) {
    body.idTipoDocumento = payload.idTipoDocumento;
  }

  if (!body.nombre) throw new Error("Name is required.");

  const remote = await updateMe(body, token);
  applyProfileResponse(remote);
  return getProfile()!;
}

/**
 * HU-02 — persists the provider profile through
 * PUT /api/users/me/provider-onboarding. Only `idTipoProveedor`, `telefono`
 * and `notasEspeciales` are sent; `especialidad`/`fotoUrl` have no backend
 * column and are therefore not persisted.
 */
export async function saveProviderProfile(
  payload: ProviderOnboardingPayload
): Promise<ProviderProfile> {
  const token = currentToken();
  if (!token) throw new Error("Missing auth token");

  const body: ProviderOnboardingRequest = {
    idTipoProveedor: payload.idTipoProveedor,
    telefono: payload.telefono ?? "",
    notasEspeciales: payload.notasEspeciales || undefined,
  };

  const remote = await onboardProvider(body, token);
  return applyProfileResponse(remote);
}

/**
 * HU-02 gate: provider type + phone are mandatory before a provider can create
 * services or open the agenda. Backed by the local caches, which are refreshed
 * from the API via hydrateProviderProfile().
 */
export function getOnboardingStatus(): OnboardingStatus {
  if (!isProvider()) return { complete: true, missing: [] };

  const user = currentUser();
  if (!user) return { complete: false, missing: ["especialidad", "telefono"] };

  const provider = readJSON<ProviderProfile | null>(STORAGE_KEYS.providerProfile, null);
  const profile = readJSON<UserProfile | null>(STORAGE_KEYS.profile, null);

  const ownProvider = provider && provider.idUsuario === user.id ? provider : null;
  const ownProfile = profile && profile.idUsuario === user.id ? profile : null;

  const missing: OnboardingGap[] = [];
  const idTipoProveedor = ownProvider?.idTipoProveedor;
  const telefono = (ownProvider?.telefono || ownProfile?.telefono || "").trim();

  if (idTipoProveedor === undefined || idTipoProveedor === null) missing.push("especialidad");
  if (!telefono) missing.push("telefono");

  return { complete: missing.length === 0, missing };
}

export interface PendingReservations {
  count: number;
  items: LocalReserva[];
}

/**
 * HU-06 guard. Local reservations carry dates (future check); provider
 * reservations from the API only expose a time, so any API reservation still
 * in state ACTIVA is conservatively treated as pending.
 */
export async function hasPendingReservations(): Promise<PendingReservations> {
  const user = currentUser();
  if (!user) return { count: 0, items: [] };

  const today = todayISO();
  let items: LocalReserva[];

  if (isProvider()) {
    items = listLocalReservas({ idProveedor: user.id, soloFuturas: true });
    const token = currentToken();
    if (token) {
      try {
        const remote = await getProviderReservations(0, 50, token);
        const seen = new Set<string>();
        for (const r of remote.content) {
          if (r.estado !== "ACTIVA") continue;
          const key = `api-${r.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push({
            // Offsets the local id space so list rendering keys stay unique.
            id: 1_000_000 + r.id,
            idServicio: 0,
            idProveedor: user.id,
            fecha: today,
            hora: (r.fechaInicio || "").slice(0, 5),
            estado: "ACTIVA",
            clienteNombre: r.clienteNombre,
            clienteCorreo: r.clienteCorreo,
            servicioNombre: r.servicioNombre,
            origen: "api",
          });
        }
      } catch {
        // API unavailable → local data alone still guards the flow.
      }
    }
  } else {
    items = listLocalReservas({ clienteCorreo: user.correo, soloFuturas: true });
  }

  return { count: items.length, items };
}

/** HU-06 — throws when pending reservations block the deactivation. */
export async function deactivateAccount(): Promise<void> {
  const profile = getProfile();
  if (!profile) throw new Error("No active session");

  const pending = await hasPendingReservations();
  if (pending.count > 0) {
    throw new Error(
      `You have ${pending.count} pending reservation${pending.count === 1 ? "" : "s"}. ` +
        "Cancel or wait for them to finish before deactivating your account."
    );
  }

  updateProfile({ estadoCuenta: "INACTIVA" });
  writeJSON(STORAGE_KEYS.deactivated, {
    idUsuario: profile.idUsuario,
    correo: profile.correo,
    fecha: todayISO(),
  });
}

/** True when this session's account was deactivated in demo mode. */
export function isDeactivated(userId: number): boolean {
  const record = readJSON<{ idUsuario?: number } | null>(STORAGE_KEYS.deactivated, null);
  return record?.idUsuario === userId;
}
