import { apiFetch } from "./api";

interface Client {
  idUsuario: number;
  nombre: string;
  apellido: string;
  correo: string;
  telefono: string;
  estadoCuenta: string;
}

interface ClientDetail extends Client {
  numeroDocumento: string;
  idTipoDocumento: number;
  idCiudad: number;
  notasEspeciales: string | null;
}

interface Reservation {
  id: number;
  servicioNombre: string;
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

interface ClientFilters {
  searchTerm?: string;
  page?: number;
  size?: number;
}

export function getClients(filters: ClientFilters = {}, token: string) {
  const params = new URLSearchParams();
  if (filters.searchTerm) params.set("searchTerm", filters.searchTerm);
  if (filters.page !== undefined) params.set("page", filters.page.toString());
  if (filters.size) params.set("size", filters.size.toString());

  const query = params.toString();
  return apiFetch<PaginatedResponse<Client>>(`/api/clients${query ? `?${query}` : ""}`, { token });
}

export function getClientById(id: number, token: string) {
  return apiFetch<ClientDetail>(`/api/clients/${id}`, { token });
}

export function getClientReservations(id: number, page = 0, size = 10, token: string) {
  return apiFetch<PaginatedResponse<Reservation>>(
    `/api/clients/${id}/reservations?page=${page}&size=${size}`,
    { token }
  );
}
