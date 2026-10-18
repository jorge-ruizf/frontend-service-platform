/**
 * profile.ts — user profile + provider onboarding + account deactivation.
 *
 * Sprint 2: localStorage-backed mock (no backend endpoints yet). The public
 * function signatures stay async where a REST call will replace the local
 * read later, so swapping to api.ts touches only this file.
 */
import {
  STORAGE_KEYS,
  readJSON,
  writeJSON,
  currentUser,
  isProvider,
  currentToken,
} from "./storage";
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

export interface ProviderProfile {
  idUsuario: number;
  /** Specialty (HU-02 mandatory). */
  especialidad?: string;
  descripcion?: string;
  fotoUrl?: string;
  idTipoProveedor?: number;
  /** Mirrors UserProfile.telefono so the onboarding gate sees one value. */
  telefono?: string;
}

export interface OnboardingStatus {
  complete: boolean;
  missing: ("especialidad" | "telefono")[];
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

export function getProviderProfile(): ProviderProfile {
  const user = currentUser();
  if (!user) throw new Error("No active session");
  const stored = readJSON<ProviderProfile | null>(STORAGE_KEYS.providerProfile, null);
  if (stored && stored.idUsuario === user.id) return stored;
  const fresh: ProviderProfile = { idUsuario: user.id };
  writeJSON(STORAGE_KEYS.providerProfile, fresh);
  return fresh;
}

export function saveProviderProfile(patch: Partial<ProviderProfile>): ProviderProfile {
  const current = getProviderProfile();
  const next: ProviderProfile = { ...current, ...patch, idUsuario: current.id };
  writeJSON(STORAGE_KEYS.providerProfile, next);

  // Phone is shared with the personal-info form (perfil).
  if (patch.telefono !== undefined) {
    const profile = getProfile();
    if (profile) updateProfile({ telefono: patch.telefono });
  }
  return next;
}

/**
 * HU-02 gate: specialty + phone are mandatory before a provider can create
 * services or open the agenda. Stored records are only trusted when they
 * belong to the session user (profiles survive logout).
 */
export function getOnboardingStatus(): OnboardingStatus {
  if (!isProvider()) return { complete: true, missing: [] };

  const user = currentUser();
  if (!user) return { complete: false, missing: ["especialidad", "telefono"] };

  const provider = readJSON<ProviderProfile | null>(STORAGE_KEYS.providerProfile, null);
  const profile = readJSON<UserProfile | null>(STORAGE_KEYS.profile, null);

  const ownProvider = provider && provider.idUsuario === user.id ? provider : null;
  const ownProfile = profile && profile.idUsuario === user.id ? profile : null;

  const missing: ("especialidad" | "telefono")[] = [];
  const especialidad = ownProvider?.especialidad?.trim();
  const telefono = (ownProvider?.telefono || ownProfile?.telefono || "").trim();

  if (!especialidad) missing.push("especialidad");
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
