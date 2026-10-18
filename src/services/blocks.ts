/**
 * blocks.ts — HU-13 spot agenda blocking against the real backend.
 *
 * Endpoints (all `@PreAuthorize("hasRole('PROVEEDOR')")` and provider-scoped):
 *   GET    /api/blocks/provider
 *   POST   /api/blocks/provider
 *   DELETE /api/blocks/{id}          ← note: NOT /blocks/provider/{id}
 *
 * Rules enforced server-side by `BloqueoServiceImpl`:
 *   • `fecha` cannot be in the past.
 *   • `horaInicio`/`horaFin` must be **both** set or **both** omitted; a
 *     single one is rejected. Omitted = full-day block.
 *   • `horaFin` must be after `horaInicio`.
 *   • Ownership is checked on delete (deleting someone else's block → 403).
 *
 * `GET` only ever returns blocks dated **today or later**, so a block for a
 * past date simply disappears from the list rather than lingering.
 */
import { apiFetch } from "./api";
import type { BloqueoRequest, BloqueoResponse } from "./types/api";
import { toHHMM } from "../utils/dates";

/** Normalised block as the UI consumes it. */
export interface Bloqueo {
  idBloqueo: number;
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:mm — undefined when the block covers the whole day. */
  horaInicio?: string;
  horaFin?: string;
  motivo: string;
}

export interface NuevoBloqueo {
  fecha: string;
  horaInicio?: string;
  horaFin?: string;
  motivo: string;
}

function normalise(raw: BloqueoResponse): Bloqueo | null {
  if (!raw || raw.idBloqueo === undefined || !raw.fecha) return null;

  const inicio = raw.horaInicio ? toHHMM(raw.horaInicio) : undefined;
  const fin = raw.horaFin ? toHHMM(raw.horaFin) : undefined;

  return {
    idBloqueo: raw.idBloqueo,
    fecha: raw.fecha,
    // Guard the both-or-neither rule even if a malformed payload slips by.
    horaInicio: inicio && fin ? inicio : undefined,
    horaFin: inicio && fin ? fin : undefined,
    motivo: raw.motivo || "",
  };
}

/** Future/active blocks for the signed-in provider, ordered by date. */
export async function listProviderBlocks(token: string): Promise<Bloqueo[]> {
  const rows = await apiFetch<BloqueoResponse[]>("/api/blocks/provider", {
    token,
  });
  return (Array.isArray(rows) ? rows : [])
    .map(normalise)
    .filter((b): b is Bloqueo => b !== null)
    .sort(
      (a, b) =>
        `${a.fecha} ${a.horaInicio || "00:00"}`.localeCompare(
          `${b.fecha} ${b.horaInicio || "00:00"}`
        )
    );
}

export async function createBlock(
  input: NuevoBloqueo,
  token: string
): Promise<Bloqueo> {
  const body: BloqueoRequest = { fecha: input.fecha, motivo: input.motivo };

  // Only forward the times when both are present, matching the backend's
  // both-or-neither rule; sending one alone yields a 400.
  if (input.horaInicio && input.horaFin) {
    body.horaInicio = input.horaInicio;
    body.horaFin = input.horaFin;
  }

  const created = await apiFetch<BloqueoResponse>("/api/blocks/provider", {
    method: "POST",
    body,
    token,
  });

  return normalise(created) ?? {
    idBloqueo: 0,
    fecha: input.fecha,
    horaInicio: input.horaInicio,
    horaFin: input.horaFin,
    motivo: input.motivo,
  };
}

export async function deleteBlock(
  idBloqueo: number,
  token: string
): Promise<void> {
  await apiFetch<void>(`/api/blocks/${idBloqueo}`, {
    method: "DELETE",
    token,
  });
}

/** True when the block spans the entire day (no times). */
export function isFullDay(b: Bloqueo): boolean {
  return !b.horaInicio || !b.horaFin;
}
