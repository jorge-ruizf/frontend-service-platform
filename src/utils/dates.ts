/**
 * dates.ts — timezone-safe date/time helpers for schedule, blocks and
 * availability computation. All times are "HH:mm", all dates "YYYY-MM-DD",
 * weekdays are ISO-8601 (1 = Lunes … 7 = Domingo).
 */

export function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Local date as YYYY-MM-DD. */
export function todayISO(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** ISO weekday (1..7) of a YYYY-MM-DD date. */
export function weekdayOf(fecha: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  const jsDay = new Date(y, m - 1, d).getDay(); // 0 = Sunday
  return jsDay === 0 ? 7 : jsDay;
}

/** "HH:mm" → minutes since midnight. */
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return NaN;
  return h * 60 + m;
}

/** minutes since midnight → "HH:mm" (wraps past 24h). */
export function hhmmOf(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
}

/**
 * Backend `LocalTime` serialises as "HH:mm:ss"; `<input type="time">` and our
 * slot maths want "HH:mm". Idempotent for values already in the short form.
 */
export function toHHMM(value?: string | null): string {
  if (!value) return "";
  const parts = value.split(":");
  if (parts.length < 2) return "";
  return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
}

export function addMinutes(hhmm: string, minutes: number): string {
  return hhmmOf(minutesOf(hhmm) + minutes);
}

/** True when the date is before today (time-independent). */
export function isPastDate(fecha: string, now: Date = new Date()): boolean {
  return fecha < todayISO(now);
}

export function isFutureDate(fecha: string, now: Date = new Date()): boolean {
  return fecha > todayISO(now);
}

/** "YYYY-MM-DD" + "HH:mm" → "YYYY-MM-DDTHH:mm:00" (backend LocalTime-friendly). */
export function composeFechaInicio(fecha: string, hora: string): string {
  return `${fecha}T${hora}:00`;
}

/** Slot start is in the past when fecha is today and hora <= now. */
export function isPastSlot(fecha: string, hora: string, now: Date = new Date()): boolean {
  const today = todayISO(now);
  if (fecha < today) return true;
  if (fecha > today) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return minutesOf(hora) <= nowMinutes;
}

/** Inclusive-overlap check in minutes: [aStart, aEnd) vs [bStart, bEnd). */
export function overlaps(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return minutesOf(aStart) < minutesOf(bEnd) && minutesOf(bStart) < minutesOf(aEnd);
}

export function formatTimeRange(inicio: string, fin: string): string {
  return `${inicio} – ${fin}`;
}

/** "2026-10-07" → "Oct 7, 2026" for lists (English UI copy). */
export function formatDateLabel(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[m - 1]} ${d}, ${y}`;
}
