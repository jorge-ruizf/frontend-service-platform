/**
 * availability.ts — HU-14 client-side availability computation.
 *
 * Merges the provider's weekly schedule (HU-12), manual blocks (HU-13) and
 * the local reservation mirror to produce the slot grid shown in the
 * booking panel. Swap this module for a real
 * GET /api/services/{id}/availability endpoint later without touching the
 * page script (same getAvailability signature).
 */
import { getDayWindow, isBlocked } from "./schedule";
import { listLocalReservas } from "./reservations";
import {
  weekdayOf,
  minutesOf,
  hhmmOf,
  isPastSlot,
  overlaps,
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

/**
 * Full slot grid for a service on a date (disabled slots included so the
 * UI can render them greyed out). Empty array = provider does not work
 * that weekday.
 */
export function getAvailability(svc: ServiceRef, fecha: string): Slot[] {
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

/** Only bookable slots. */
export function getOpenSlots(svc: ServiceRef, fecha: string): Slot[] {
  return getAvailability(svc, fecha).filter((s) => s.estado === "DISPONIBLE");
}
