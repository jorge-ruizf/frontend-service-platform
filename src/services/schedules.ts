/**
 * schedules.ts — HU-12 weekly schedule management against the real backend.
 *
 * Endpoints (both `@PreAuthorize("hasRole('PROVEEDOR')")`):
 *   GET  /api/schedules/service/{serviceId}
 *   POST /api/schedules/service/{serviceId}
 *
 * ── Two contracts that drive this module ──────────────────────────────────
 *
 * 1. **Scoped per service, not per provider.** The endpoint is keyed by
 *    `serviceId` and rejects a service the caller does not own (403). The UI
 *    therefore has to pick which service it is editing.
 *
 * 2. **POST is a FULL REPLACE.** `HorarioServiceImpl.defineSchedule` runs
 *    `deleteByIdServicio(...)` then inserts whatever list it was handed. Any
 *    range you drop is *gone from the database*, not "left untouched".
 *
 * Point 2 is why the model carries **multiple ranges per weekday**. The live
 * data has split shifts (service 6 owns Monday 08:00–12:00 *and* 14:00–18:00);
 * a single start/end pair per day would silently delete half of it on save.
 *
 * Weekdays are ISO-8601 (1 = Lunes … 7 = Domingo). Times are "HH:mm"; the
 * backend serialises `LocalTime` as "HH:mm:ss", so responses go through
 * `toHHMM()`.
 */
import { apiFetch } from "./api";
import type { HorarioRequest, HorarioResponse } from "./types/api";
import { DIAS_SEMANA } from "./constants";
import { toHHMM, minutesOf } from "../utils/dates";

/** One working window on a given weekday. */
export interface RangoHorario {
  horaInicio: string;
  horaFin: string;
}

/**
 * A weekday with **zero or more** windows. An empty `rangos` array means the
 * provider does not work that day, which is expressed server-side by sending
 * no rows for it.
 */
export interface DiaConRangos {
  dia: number;
  rangos: RangoHorario[];
}

/** All seven ISO weekdays, in order. */
export type SemanaHorario = DiaConRangos[];

/** Always returns the 7 weekdays so callers can index by `dia` safely. */
export function semanaVacia(): SemanaHorario {
  return DIAS_SEMANA.map(({ dia }) => ({ dia, rangos: [] }));
}

/* ------------------------- Backend <-> model ------------------------- */

/** Flat row list. This is exactly what POST consumes. */
export function toHorarioRequests(semana: SemanaHorario): HorarioRequest[] {
  return semana.flatMap((day) =>
    day.rangos.map((r) => ({
      idDiaSemana: day.dia,
      horaInicio: r.horaInicio,
      horaFin: r.horaFin,
    }))
  );
}

/**
 * Groups the flat response into the 7-day model, preserving the order the
 * backend returned (it sorts by day then start time). Unknown weekdays are
 * ignored rather than crashing the grid.
 */
export function fromHorarioResponses(rows: HorarioResponse[]): SemanaHorario {
  const semana = semanaVacia();

  for (const row of rows) {
    const dia = row.idDiaSemana;
    const inicio = toHHMM(row.horaInicio);
    const fin = toHHMM(row.horaFin);
    if (!dia || !inicio || !fin) continue;

    const day = semana.find((d) => d.dia === dia);
    if (!day) continue;
    day.rangos.push({ horaInicio: inicio, horaFin: fin });
  }

  return semana;
}

/* ------------------------------ Transport ------------------------------ */

export async function getServiceSchedule(
  serviceId: number,
  token: string
): Promise<SemanaHorario> {
  const rows = await apiFetch<HorarioResponse[]>(
    `/api/schedules/service/${serviceId}`,
    { token }
  );
  return fromHorarioResponses(Array.isArray(rows) ? rows : []);
}

/**
 * Persists the whole week (full replace). Returns the schedule the server
 * actually stored — always re-render from this, never from the local draft,
 * so the grid cannot drift from the database.
 */
export async function saveServiceSchedule(
  serviceId: number,
  semana: SemanaHorario,
  token: string
): Promise<SemanaHorario> {
  const rows = await apiFetch<HorarioResponse[]>(
    `/api/schedules/service/${serviceId}`,
    {
      method: "POST",
      body: toHorarioRequests(semana),
      token,
    }
  );
  return fromHorarioResponses(Array.isArray(rows) ? rows : []);
}

/* ----------------------------- Validation ----------------------------- */

/**
 * Mirrors the backend rules so the obvious mistakes are caught before the
 * round trip. Returns a message, or null when the week is savable.
 *
 * The API rejects an empty list outright ("Debe definir al menos un horario"),
 * so a week with no ranges at all cannot be cleared from the UI — deleting the
 * final range needs a separate "clear week" action that skips the save.
 */
export function validateSemana(semana: SemanaHorario): string | null {
  const total = semana.reduce((acc, d) => acc + d.rangos.length, 0);
  if (total === 0) {
    return "Add at least one working range before saving.";
  }

  for (const day of semana) {
    const label = DIAS_SEMANA.find((d) => d.dia === day.dia)?.nombre || `Day ${day.dia}`;

    // The backend validates in (day, start) order, so sort the same way to
    // guarantee identical overlap detection.
    const sorted = [...day.rangos].sort(
      (a, b) => minutesOf(a.horaInicio) - minutesOf(b.horaInicio)
    );

    for (const r of sorted) {
      if (!r.horaInicio || !r.horaFin) {
        return `${label}: start and end times are required.`;
      }
      if (minutesOf(r.horaFin) <= minutesOf(r.horaInicio)) {
        return `${label}: ${r.horaFin} must be after ${r.horaInicio}.`;
      }
    }

    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const next = sorted[i];
      if (minutesOf(prev.horaFin) > minutesOf(next.horaInicio)) {
        return `${label}: ${prev.horaInicio}–${prev.horaFin} overlaps ${next.horaInicio}–${next.horaFin}.`;
      }
    }
  }

  return null;
}

/** Total booked minutes across the week — handy for a compact summary. */
export function horasSemanales(semana: SemanaHorario): number {
  return semana.reduce(
    (acc, day) =>
      acc +
      day.rangos.reduce(
        (sum, r) => sum + (minutesOf(r.horaFin) - minutesOf(r.horaInicio)),
        0
      ),
    0
  );
}
