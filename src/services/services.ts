import { apiFetch } from "./api";

interface Service {
  id: number;
  nombre: string;
  descripcion: string;
  categoria: string;
  duracion: number;
  precio: number;
  idProveedor: number;
  idRecursos: number;
  activo: boolean;
}

interface PaginatedResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

interface ServiceFilters {
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  size?: number;
}

export function getServices(filters: ServiceFilters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.minPrice) params.set("minPrice", filters.minPrice.toString());
  if (filters.maxPrice) params.set("maxPrice", filters.maxPrice.toString());
  if (filters.page !== undefined) params.set("page", filters.page.toString());
  if (filters.size) params.set("size", filters.size.toString());

  const query = params.toString();
  return apiFetch<PaginatedResponse<Service>>(`/api/services${query ? `?${query}` : ""}`);
}

export function createService(data: Omit<Service, "id" | "idProveedor" | "activo">, token: string) {
  return apiFetch<Service>("/api/services", { method: "POST", body: data, token });
}
