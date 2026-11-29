/**
 * reservationStates.ts — presentation rules for the six reservation states
 * the backend can return (Sprint 3). The BACKEND stays the authority: these
 * helpers only decide which buttons to *offer*; every action is still
 * validated server-side and a 409 is shown to the user as-is.
 */
import type { EstadoDestino, EstadoReserva } from "../services/types/api";

export const ESTADO_LABEL: Record<EstadoReserva, string> = {
  ACTIVA: "Active",
  CONFIRMADA: "Confirmed",
  EN_PROCESO: "In progress",
  COMPLETADA: "Completed",
  CANCELADA: "Cancelled",
  NO_ASISTIO: "No-show",
};

const ESTADO_COLOR: Record<EstadoReserva, string> = {
  ACTIVA: "text-emerald-400",
  CONFIRMADA: "text-teal-300",
  EN_PROCESO: "text-amber-300",
  COMPLETADA: "text-sky-300",
  CANCELADA: "text-red-400",
  NO_ASISTIO: "text-orange-400",
};

export function estadoLabel(estado?: string): string {
  return ESTADO_LABEL[estado as EstadoReserva] ?? estado ?? "—";
}

export function estadoColor(estado?: string): string {
  return ESTADO_COLOR[estado as EstadoReserva] ?? "text-white/60";
}

/** HU-18 matrix (mirrors ReservaStatusTransitionPolicy). */
const NEXT_STATES: Partial<Record<EstadoReserva, EstadoDestino[]>> = {
  ACTIVA: ["CONFIRMADA", "EN_PROCESO", "COMPLETADA", "NO_ASISTIO"],
  CONFIRMADA: ["EN_PROCESO", "COMPLETADA", "NO_ASISTIO"],
  EN_PROCESO: ["COMPLETADA"],
};

/** Provider status buttons to offer for a reservation in `estado`. */
export function nextStates(estado?: string): EstadoDestino[] {
  return NEXT_STATES[estado as EstadoReserva] ?? [];
}

/** HU-17: only ACTIVA and CONFIRMADA can be rescheduled. */
export function canReschedule(estado?: string): boolean {
  return estado === "ACTIVA" || estado === "CONFIRMADA";
}

/** HU-19: only ACTIVA and CONFIRMADA can be cancelled. */
export function canCancel(estado?: string): boolean {
  return estado === "ACTIVA" || estado === "CONFIRMADA";
}

/** Escapes text before injecting it with innerHTML. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
