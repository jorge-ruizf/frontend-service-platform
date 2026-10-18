import { apiFetch, ApiError } from "./api";
import { STORAGE_KEYS, readJSON, writeJSON, currentUser } from "./storage";
import { todayISO } from "../utils/dates";

interface ReservaRequest {
  idServicio: number;
  fechaInicio: string;
}

interface ReservaResponse {
  id: number;
  servicioNombre: string;
  clienteNombre: string;
  clienteCorreo: string;
  fechaInicio: string;
  estado: string;
}

interface PaginatedResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

/** Extra context the page has but the backend does not accept yet. */
export interface LocalBookingContext {
  /** YYYY-MM-DD of the booked slot. */
  fecha: string;
  idProveedor: number;
  duracion?: number;
  servicioNombre?: string;
}

export interface CreateReservationResult {
  /** True when the booking was only stored locally (API unreachable). */
  demo: boolean;
}

/**
 * Books a slot. Real POST first (the backend expects a time-only
 * `fechaInicio`); the local mirror always records fecha + hora so
 * availability, the agenda fallback and the deactivation guard work.
 * Network failure falls back to a local-only booking (demo mode).
 */
export async function createReservation(
  data: ReservaRequest,
  token: string,
  ctx?: LocalBookingContext
): Promise<CreateReservationResult> {
  const user = currentUser();

  const mirror = (origen: "api" | "local") => {
    if (!ctx) return;
    recordLocalReserva({
      idServicio: data.idServicio,
      idProveedor: ctx.idProveedor,
      fecha: ctx.fecha,
      hora: data.fechaInicio.slice(0, 5),
      estado: "ACTIVA",
      clienteNombre: user?.nombre || "",
      clienteCorreo: user?.correo || "",
      servicioNombre: ctx.servicioNombre,
      duracion: ctx.duracion,
      origen,
    });
  };

  try {
    await apiFetch<ReservaResponse>("/api/reservations", {
      method: "POST",
      body: data,
      token,
    });
    mirror("api");
    return { demo: false };
  } catch (err) {
    if (err instanceof ApiError && err.status !== 0) throw err;
    mirror("local");
    return { demo: true };
  }
}

export function getProviderReservations(page = 0, size = 10, token: string) {
  return apiFetch<PaginatedResponse<ReservaResponse>>(
    `/api/reservations/provider?page=${page}&size=${size}`,
    { token }
  );
}

/* -------------------------------------------------------------------------
 * Local reservation mirror (Sprint 2).
 * Every booking is recorded here so availability (HU-14), the provider
 * agenda fallback and the deactivation guard (HU-06) can work before the
 * backend exposes date-aware reservation endpoints.
 * ---------------------------------------------------------------------- */

export interface LocalReserva {
  id: number;
  idServicio: number;
  idProveedor: number;
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:mm */
  hora: string;
  estado: "ACTIVA" | "CANCELADA" | "FINALIZADA";
  clienteNombre: string;
  clienteCorreo: string;
  servicioNombre?: string;
  /** Service duration in minutes (slot overlap math). */
  duracion?: number;
  origen: "api" | "local";
}

export interface LocalReservaFilter {
  idServicio?: number;
  idProveedor?: number;
  clienteCorreo?: string;
  /** Only reservations starting today or later. */
  soloFuturas?: boolean;
}

function localId(): number {
  const list = readJSON<LocalReserva[]>(STORAGE_KEYS.reservas, []);
  const max = list.reduce((acc, r) => Math.max(acc, r.id), 0);
  return max + 1;
}

export function listLocalReservas(filter: LocalReservaFilter = {}): LocalReserva[] {
  const today = todayISO();
  return readJSON<LocalReserva[]>(STORAGE_KEYS.reservas, [])
    .filter((r) => {
      if (filter.idServicio !== undefined && r.idServicio !== filter.idServicio) return false;
      if (filter.idProveedor !== undefined && r.idProveedor !== filter.idProveedor) return false;
      if (filter.clienteCorreo && r.clienteCorreo !== filter.clienteCorreo) return false;
      if (filter.soloFuturas && r.fecha < today) return false;
      return true;
    })
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
}

export function recordLocalReserva(
  data: Omit<LocalReserva, "id">
): LocalReserva {
  const created: LocalReserva = { ...data, id: localId() };
  const list = readJSON<LocalReserva[]>(STORAGE_KEYS.reservas, []);
  list.push(created);
  writeJSON(STORAGE_KEYS.reservas, list);
  return created;
}

export function cancelLocalReserva(id: number): void {
  const list = readJSON<LocalReserva[]>(STORAGE_KEYS.reservas, []);
  const target = list.find((r) => r.id === id);
  if (target) target.estado = "CANCELADA";
  writeJSON(STORAGE_KEYS.reservas, list);
}
