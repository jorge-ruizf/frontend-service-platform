import { apiFetch } from "./api";
import type { RecursoRequest, RecursoResponse } from "./types/api";

/**
 * HU-20 — physical resources. A service must point to an existing,
 * active resource owned by the provider (`idRecursos`).
 */

/** `GET /api/resources/mine` — active and inactive resources of the caller. */
export function getMyResources(token: string) {
  return apiFetch<RecursoResponse[]>("/api/resources/mine", { token });
}

/** `POST /api/resources` — 201; duplicate name answers 409. */
export function createResource(data: RecursoRequest, token: string) {
  return apiFetch<RecursoResponse>("/api/resources", {
    method: "POST",
    body: data,
    token,
  });
}

/** `PATCH /api/resources/{id}/inactivate` — 409 when future bookings use it. */
export function inactivateResource(id: number, token: string) {
  return apiFetch<RecursoResponse>(`/api/resources/${id}/inactivate`, {
    method: "PATCH",
    token,
  });
}