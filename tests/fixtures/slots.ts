import type { APIRequestContext } from "@playwright/test";

/**
 * tests/fixtures/slots.ts — deterministic availability helpers.
 *
 * `POST /api/reservations` is irreversible and slots are single-booked, so a
 * fixed date would make the booking suite pass only once. Instead, tests scan
 * forward for the first date that still reports a `LIBRE` slot and use it.
 *
 * The returned `hora` is the start of the server's slot. The UI renders that
 * slot 1:1 as one chip labelled with its real `horaInicio – horaFin` range, so
 * booking tests can target the start directly.
 */

const API_BASE_URL = process.env.PUBLIC_API_URL || "http://localhost:8080";

export interface FreeSlot {
  fecha: string;
  hora: string;
  horaFin: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, days: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Returns the first available slot for `serviceId` starting tomorrow, scanning
 * up to `maxDays`. Returns `null` when every day in the window is full or the
 * service has no schedule (the caller should `test.skip`).
 *
 * The window is deliberately wide (180 days): bookings are irreversible, so a
 * long-lived dev database eventually exhausts the near-term weeks. There is
 * still one slot per weekly schedule, so the scan finds the next free week
 * instead of silently skipping the whole booking suite.
 */
export async function findFreeSlot(
  request: APIRequestContext,
  jwt: string,
  serviceId: number,
  maxDays = 180
): Promise<FreeSlot | null> {
  const start = addDays(new Date(), 1);
  // Probe in small concurrent batches: a 180-day sequential scan exceeds the
  // per-test timeout once the near-term weeks are fully booked. Batches keep
  // day order (the first free date wins) while cutting wall-clock time ~10x.
  const BATCH = 14;

  for (let offset = 0; offset < maxDays; offset += BATCH) {
    const dates: string[] = [];
    const size = Math.min(BATCH, maxDays - offset);
    for (let i = 0; i < size; i++) {
      dates.push(toISO(addDays(start, offset + i)));
    }

    const responses = await Promise.all(
      dates.map((fecha) =>
        request.get(
          `${API_BASE_URL}/api/availability?serviceId=${serviceId}&fecha=${fecha}`,
          { headers: { Authorization: `Bearer ${jwt}` } }
        )
      )
    );

    for (let i = 0; i < responses.length; i++) {
      const res = responses[i];
      if (!res.ok()) continue;

      const body = (await res.json()) as {
        slots?: { horaInicio?: string; horaFin?: string; estado?: string }[];
      };
      const slot = (body.slots || []).find((s) => s.estado === "LIBRE");
      if (slot?.horaInicio) {
        return {
          fecha: dates[i],
          hora: slot.horaInicio.slice(0, 5),
          horaFin: (slot.horaFin || slot.horaInicio).slice(0, 5),
        };
      }
    }
  }

  return null;
}
