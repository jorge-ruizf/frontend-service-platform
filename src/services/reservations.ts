import { apiFetch } from "./api";

interface ReservaRequest {
  idServicio: number;
  fechaInicio: string;
}

interface ReservaResponse {
  id: number;
  servicioNombre: string;
  clienteNombre: string;
  clienteCorreo: string;
  fechaInicio: string;
  estado: string;
}

interface PaginatedResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export function createReservation(data: ReservaRequest, token: string) {
  return apiFetch<ReservaResponse>("/api/reservations", {
    method: "POST",
    body: data,
    token,
  });
}

export function getProviderReservations(page = 0, size = 10, token: string) {
  return apiFetch<PaginatedResponse<ReservaResponse>>(
    `/api/reservations/provider?page=${page}&size=${size}`,
    { token }
  );
}
