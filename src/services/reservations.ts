import { apiFetch, ApiError } from "./api";
import type {
  EstadoDestino,
  MisReservasResponse,
  ReservaRequest,
  ReservaRescheduleRequest,
  ReservaResponse,
  EstadoReserva,
} from "./types/api";
import { STORAGE_KEYS, readJSON, writeJSON, currentUser } from "./storage";
import { todayISO } from "../utils/dates";

interface PaginatedResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

/** Extra context the page has but the API response does not echo back. */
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
  /** Server response when the real request succeeded. */
  reservation?: ReservaResponse;
}

/**
 * Books a slot through `POST /api/reservations`.
 *
 * The backend now requires both `fecha` (YYYY-MM-DD) and `fechaInicio`
 * (HH:mm) and returns the booking with a real date. The local mirror keeps
 * the offline demo path and pending-reservation preflight working; real 4xx
 * responses are surfaced and never silently mirrored.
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
    const reservation = await apiFetch<ReservaResponse>("/api/reservations", {
      method: "POST",
      body: data,
      token,
    });
    mirror("api");
    return { demo: false, reservation };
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
 * Sprint 3 — reservation lifecycle (HU-16, HU-17, HU-18, HU-19).
 * These calls never fall back to the local mirror: a real 4xx/5xx must
 * reach the user so they know the reservation did NOT change.
 * ---------------------------------------------------------------------- */

/** HU-16 — `GET /api/reservations/mine` (CLIENTE: own bookings; PROVEEDOR: bookings of own services). */
export function getMyReservations(page = 0, size = 10, token: string) {
  return apiFetch<MisReservasResponse>(
    `/api/reservations/mine?page=${page}&size=${size}`,
    { token }
  );
}

/** HU-19 — `PATCH /api/reservations/{id}/cancel` (client within the window, provider before it starts). */
export function cancelReservation(id: number, token: string) {
  return apiFetch<ReservaResponse>(`/api/reservations/${id}/cancel`, {
    method: "PATCH",
    token,
  });
}

/** HU-17 — `PATCH /api/reservations/{id}/reschedule` (ACTIVA or CONFIRMADA only). */
export function rescheduleReservation(
  id: number,
  data: ReservaRescheduleRequest,
  token: string
) {
  return apiFetch<ReservaResponse>(`/api/reservations/${id}/reschedule`, {
    method: "PATCH",
    body: data,
    token,
  });
}

/** HU-18 — `PATCH /api/reservations/{id}/status` (provider owner only). */
export function updateReservationStatus(
  id: number,
  estado: EstadoDestino,
  token: string
) {
  return apiFetch<ReservaResponse>(`/api/reservations/${id}/status`, {
    method: "PATCH",
    body: { estado },
    token,
  });
}

/* -------------------------------------------------------------------------
 * Local reservation mirror (offline demo only).
 * The API is the source of truth; this mirror keeps the booking panel and
 * deactivation preflight usable when the backend cannot be reached.
 * ---------------------------------------------------------------------- */

export interface LocalReserva {
  id: number;
  idServicio: number;
  idProveedor: number;
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:mm */
  hora: string;
  estado: EstadoReserva;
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
