/**
 * schedule.ts — provider working hours (HU-12) and manual date/slot
 * blocks (HU-13). localStorage-backed for Sprint 2; the shape mirrors the
 * DTO the backend will expose.
 *
 * Weekdays use ISO numbering: 1 = Lunes … 7 = Domingo.
 * Times are "HH:mm", dates "YYYY-MM-DD".
 * A block without horaInicio/horaFin covers the whole day.
 */
import { STORAGE_KEYS, readJSON, writeJSON } from "./storage";
import { DIAS_SEMANA } from "./constants";
import { listLocalReservas } from "./reservations";
import { minutesOf, overlaps } from "../utils/dates";

export interface DiaHorario {
  dia: number;
  activo: boolean;
  horaInicio: string;
  horaFin: string;
}

export interface HorarioSemanal {
  idProveedor: number;
  dias: DiaHorario[];
}

export interface Bloqueo {
  id: string;
  fecha: string;
  horaInicio?: string;
  horaFin?: string;
  motivo: string;
  creadoEn: string;
}

type ScheduleStore = Record<string, HorarioSemanal>;
type BlockStore = Record<string, Bloqueo[]>;

function dayLabel(dia: number): string {
  return DIAS_SEMANA.find((d) => d.dia === dia)?.nombre || `Day ${dia}`;
}

/** Mon–Fri 08:00–17:00, seeded on first read. */
export function defaultSchedule(idProveedor: number): HorarioSemanal {
  return {
    idProveedor,
    dias: DIAS_SEMANA.map(({ dia }) => ({
      dia,
      activo: dia <= 5,
      horaInicio: "08:00",
      horaFin: "17:00",
    })),
  };
}

export function getWeeklySchedule(idProveedor: number): HorarioSemanal {
  const store = readJSON<ScheduleStore>(STORAGE_KEYS.schedule, {});
  const existing = store[String(idProveedor)];
  if (existing && Array.isArray(existing.dias) && existing.dias.length === 7) {
    return existing;
  }
  const seeded = defaultSchedule(idProveedor);
  store[String(idProveedor)] = seeded;
  writeJSON(STORAGE_KEYS.schedule, store);
  return seeded;
}

export function saveWeeklySchedule(schedule: HorarioSemanal): void {
  const store = readJSON<ScheduleStore>(STORAGE_KEYS.schedule, {});
  store[String(schedule.idProveedor)] = schedule;
  writeJSON(STORAGE_KEYS.schedule, store);
}

/** Returns an error message, or null when the schedule is valid. */
export function validateSchedule(schedule: HorarioSemanal): string | null {
  const active = schedule.dias.filter((d) => d.activo);
  if (active.length === 0) {
    return "Select at least one working day.";
  }
  for (const d of active) {
    if (!d.horaInicio || !d.horaFin) {
      return `${dayLabel(d.dia)}: start and end times are required.`;
    }
    if (minutesOf(d.horaInicio) >= minutesOf(d.horaFin)) {
      return `${dayLabel(d.dia)}: end time must be after the start time.`;
    }
  }
  return null;
}

/** Active working window for an ISO weekday, or undefined when off/inactive. */
export function getDayWindow(
  idProveedor: number,
  dia: number
): DiaHorario | undefined {
  const day = getWeeklySchedule(idProveedor).dias.find((d) => d.dia === dia);
  return day?.activo ? day : undefined;
}

/* ------------------------- Date / slot blocks ------------------------- */

export function getBlocks(idProveedor: number): Bloqueo[] {
  const store = readJSON<BlockStore>(STORAGE_KEYS.blocks, {});
  return (store[String(idProveedor)] || []).sort((a, b) =>
    `${a.fecha} ${a.horaInicio || "00:00"}`.localeCompare(
      `${b.fecha} ${b.horaInicio || "00:00"}`
    )
  );
}

export function addBlock(
  idProveedor: number,
  data: Omit<Bloqueo, "id" | "creadoEn">
): Bloqueo {
  const store = readJSON<BlockStore>(STORAGE_KEYS.blocks, {});
  const list = store[String(idProveedor)] || [];
  const created: Bloqueo = {
    ...data,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    creadoEn: new Date().toISOString(),
  };
  list.push(created);
  store[String(idProveedor)] = list;
  writeJSON(STORAGE_KEYS.blocks, store);
  return created;
}

export function removeBlock(idProveedor: number, id: string): void {
  const store = readJSON<BlockStore>(STORAGE_KEYS.blocks, {});
  const list = (store[String(idProveedor)] || []).filter((b) => b.id !== id);
  store[String(idProveedor)] = list;
  writeJSON(STORAGE_KEYS.blocks, store);
}

/**
 * True when [ini, fin) intersects a block on `fecha`.
 * A block without times blocks the entire day.
 */
export function isBlocked(
  idProveedor: number,
  fecha: string,
  ini: string,
  fin: string
): boolean {
  return getBlocks(idProveedor).some((b) => {
    if (b.fecha !== fecha) return false;
    if (!b.horaInicio || !b.horaFin) return true;
    return overlaps(ini, fin, b.horaInicio, b.horaFin);
  });
}

/** Optional overlap warning against known local reservations. */
export function blockConflictsWithReservation(
  idProveedor: number,
  fecha: string,
  horaInicio?: string,
  horaFin?: string
): boolean {
  const reservas = listLocalReservas({ idProveedor }).filter(
    (r) => r.fecha === fecha && r.estado === "ACTIVA"
  );
  if (reservas.length === 0) return false;

  // Full-day block conflicts with any reservation that day.
  if (!horaInicio || !horaFin) return true;

  // Otherwise a conflict exists when a booking starts inside the block.
  return reservas.some((r) => r.hora >= horaInicio && r.hora < horaFin);
}
