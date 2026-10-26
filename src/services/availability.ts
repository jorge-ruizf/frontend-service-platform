/**
 * availability.ts — HU-14 client availability.
 *
 * Primary source: `GET /api/availability?serviceId={id}&fecha=YYYY-MM-DD`.
 * The backend combines the service schedule (HU-12), provider blocks (HU-13)
 * and active reservations, so the client no longer has to guess the schedule.
 *
 * A local computation remains as an offline-only fallback (network failure,
 * `ApiError.status === 0`) so the booking panel still renders in demo mode.
 * Authentication/validation errors are surfaced instead of hidden.
 */
import { apiFetch, ApiError } from "./api";
import type {
  AvailabilityResponse,
  AvailabilitySlotEstado,
} from "./types/api";
import { getDayWindow, isBlocked } from "./schedule";
import { listLocalReservas } from "./reservations";
import {
  weekdayOf,
  minutesOf,
  hhmmOf,
  isPastSlot,
  overlaps,
  toHHMM,
} from "../utils/dates";

export type SlotEstado =
  | "DISPONIBLE"
  | "RESERVADO"
  | "BLOQUEADO"
  | "PASADO"
  | "FUERA_HORARIO";

export interface Slot {
  /** "HH:mm" slot start. */
  hora: string;
  /** "HH:mm" slot end (start + service duration). */
  fin: string;
  estado: SlotEstado;
}

export interface ServiceRef {
  id: number;
  idProveedor: number;
  duracion: number;
}

export interface AvailabilityResult {
  slots: Slot[];
  /** `api` = authoritative server data; `local` = offline fallback only. */
  source: "api" | "local";
}

const SLOT_LABELS: Record<SlotEstado, string> = {
  DISPONIBLE: "Available",
  RESERVADO: "Booked",
  BLOQUEADO: "Blocked by the provider",
  PASADO: "Time already passed",
  FUERA_HORARIO: "Outside working hours",
};

export function slotLabel(estado: SlotEstado): string {
  return SLOT_LABELS[estado];
}

function mapServerEstado(estado?: AvailabilitySlotEstado): SlotEstado {
  if (estado === "LIBRE") return "DISPONIBLE";
  if (estado === "OCUPADA") return "RESERVADO";
  return "BLOQUEADO";
}

/**
 * Offline-only fallback. Merges the locally cached schedule, blocks and
 * reservation mirror. Never used when the API returns a real HTTP error.
 */
export function getLocalAvailability(svc: ServiceRef, fecha: string): Slot[] {
  // Match the live contract: slots span the service's listed duration.
  const step = svc.duracion > 0 ? svc.duracion : 60;
  const window = getDayWindow(svc.idProveedor, weekdayOf(fecha));
  if (!window) return [];

  const reservas = listLocalReservas({ idProveedor: svc.idProveedor }).filter(
    (r) => r.fecha === fecha && r.estado === "ACTIVA"
  );

  const slots: Slot[] = [];
  const end = minutesOf(window.horaFin);

  for (let start = minutesOf(window.horaInicio); start + step <= end; start += step) {
    const hora = hhmmOf(start);
    const fin = hhmmOf(start + step);

    let estado: SlotEstado = "DISPONIBLE";

    const taken = reservas.some((r) => {
      const rEnd = minutesOf(r.hora) + (r.duracion || step);
      return overlaps(hora, fin, r.hora, hhmmOf(rEnd));
    });

    if (taken) estado = "RESERVADO";
    else if (isBlocked(svc.idProveedor, fecha, hora, fin)) estado = "BLOQUEADO";
    else if (isPastSlot(fecha, hora)) estado = "PASADO";

    slots.push({ hora, fin, estado });
  }

  return slots;
}

/**
 * Reads availability for a service/date. Requires the session JWT because the
 * endpoint is authenticated for every role.
 */
export async function getAvailability(
  svc: ServiceRef,
  fecha: string,
  token: string | null
): Promise<AvailabilityResult> {
  if (!token) {
    throw new ApiError("Sign in to check availability", 401);
  }

  try {
    const data = await apiFetch<AvailabilityResponse>(
      `/api/availability?serviceId=${encodeURIComponent(String(svc.id))}&fecha=${encodeURIComponent(fecha)}`,
      { token }
    );

    // 1:1 mapping: the backend already emits the bookable ranges (a 60-minute
    // slot stays 60 minutes). Only the start/end format is normalized, and a
    // slot whose start already passed today is disabled without altering its
    // real range.
    const slots = (data.slots ?? [])
      .map((slot) => {
        const hora = toHHMM(slot.horaInicio);
        const fin = toHHMM(slot.horaFin);
        const estado = mapServerEstado(slot.estado);
        return {
          hora,
          fin,
          estado:
            estado === "DISPONIBLE" && isPastSlot(fecha, hora)
              ? "PASADO"
              : estado,
        } as Slot;
      })
      .filter((slot) => slot.hora && slot.fin);

    return { slots, source: "api" };
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) {
      return { slots: getLocalAvailability(svc, fecha), source: "local" };
    }
    throw err;
  }
}

/** Only bookable slots. */
export async function getOpenSlots(
  svc: ServiceRef,
  fecha: string,
  token: string | null
): Promise<Slot[]> {
  const { slots } = await getAvailability(svc, fecha, token);
  return slots.filter((slot) => slot.estado === "DISPONIBLE");
}
