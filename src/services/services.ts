import { apiFetch, ApiError } from "./api";
import { STORAGE_KEYS, readJSON, writeJSON, currentUser } from "./storage";

export interface Service {
  id: number;
  nombre: string;
  descripcion: string;
  categoria: string;
  duracion: number;
  precio: number;
  idProveedor: number;
  idRecursos: number;
  /** HU-21 — simultaneous bookings allowed per time slot (default 1). */
  aforo?: number;
  activo: boolean;
}

export interface PaginatedResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export interface ServiceFilters {
  category?: string;
  providerId?: number;
  minPrice?: number;
  maxPrice?: number;
  page?: number;
  size?: number;
}

export type CreateServiceInput = Omit<Service, "id" | "idProveedor" | "activo">;

/**
 * HU-10 — editable service fields. The backend `PUT /api/services/{id}`
 * replaces the whole record, so `updateMyService` fills the missing fields
 * from the cached service before sending.
 */
export interface ServiceUpdate {
  nombre?: string;
  descripcion?: string;
  categoria?: string;
  duracion?: number;
  precio?: number;
  idRecursos?: number;
}

/** Full body accepted by `POST /api/services` and `PUT /api/services/{id}`. */
export interface ServiceWritePayload {
  nombre: string;
  descripcion: string;
  categoria: string;
  duracion: number;
  precio: number;
  idRecursos: number;
}

/* ------------------------- Real catalog API ------------------------- */

export function getServices(filters: ServiceFilters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.providerId) params.set("providerId", filters.providerId.toString());
  if (filters.minPrice) params.set("minPrice", filters.minPrice.toString());
  if (filters.maxPrice) params.set("maxPrice", filters.maxPrice.toString());
  if (filters.page !== undefined) params.set("page", filters.page.toString());
  if (filters.size) params.set("size", filters.size.toString());

  const query = params.toString();
  return apiFetch<PaginatedResponse<Service>>(`/api/services${query ? `?${query}` : ""}`);
}

export function createService(data: CreateServiceInput, token: string) {
  return apiFetch<Service>("/api/services", { method: "POST", body: data, token });
}

/**
 * HU-10 — `PUT /api/services/{id}` (provider-owned services only).
 * Requires the complete `ServiceRequest`; partial patches must be merged by
 * the caller. Foreign services currently answer 400 on `main` (the 403 fix is
 * still unmerged), so the UI surfaces whichever message the server returns.
 */
export function updateService(
  id: number,
  data: ServiceWritePayload,
  token: string
) {
  return apiFetch<Service>(`/api/services/${id}`, {
    method: "PUT",
    body: data,
    token,
  });
}

/**
 * HU-21 — `PATCH /api/services/{id}/aforo` `{ aforo }` (provider owner only).
 * 400 when aforo < 1; 409 when the new capacity is lower than the bookings
 * already accepted at the busiest time slot.
 */
export function updateServiceAforo(id: number, aforo: number, token: string) {
  return apiFetch<Service>(`/api/services/${id}/aforo`, {
    method: "PATCH",
    body: { aforo },
    token,
  });
}

/* ----------------- Provider service management (mock) --------------- */

/**
 * Local snapshot of everything the provider UI knows: API-seeded records
 * plus locally created/edited/inactivated ones. `dirty` marks ids whose
 * local state must not be overwritten by a re-sync.
 */
interface ProviderServicesStore {
  services: Service[];
  dirty: string[];
}

function readStore(): ProviderServicesStore {
  const store = readJSON<ProviderServicesStore>(STORAGE_KEYS.servicesMeta, {
    services: [],
    dirty: [],
  });
  return {
    services: Array.isArray(store.services) ? store.services : [],
    dirty: Array.isArray(store.dirty) ? store.dirty : [],
  };
}

function writeStore(store: ProviderServicesStore): void {
  writeJSON(STORAGE_KEYS.servicesMeta, store);
}

function upsertLocal(service: Service, dirty: boolean): void {
  const store = readStore();
  const idx = store.services.findIndex((s) => s.id === service.id);
  if (idx >= 0) store.services[idx] = service;
  else store.services.push(service);
  if (dirty) {
    if (!store.dirty.includes(String(service.id))) {
      store.dirty.push(String(service.id));
    }
  } else {
    // A server-confirmed record is no longer pending; allow re-sync to
    // overwrite it with future server truth.
    store.dirty = store.dirty.filter((id) => id !== String(service.id));
  }
  writeStore(store);
}

/**
 * Pulls the provider's active services from the API into the local
 * snapshot. Records with local edits (dirty) and locally created records
 * (negative ids) are never overwritten.
 */
export async function syncMyServices(idProveedor: number, token: string): Promise<void> {
  if (!token) return;
  try {
    const page = await getServices({ providerId: idProveedor, size: 100 });
    const store = readStore();
    const dirty = new Set(store.dirty);

    for (const remote of page.content) {
      if (remote.idProveedor !== idProveedor) continue;
      if (dirty.has(String(remote.id))) continue;
      const idx = store.services.findIndex((s) => s.id === remote.id);
      if (idx >= 0) store.services[idx] = remote;
      else store.services.push(remote);
    }
    writeStore(store);
  } catch {
    // API unavailable → local snapshot alone still powers the view.
  }
}

/** All services for a provider, local state applied (active AND inactive). */
export function listMyServices(idProveedor: number): Service[] {
  return readStore()
    .services.filter((s) => s.idProveedor === idProveedor)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function getMyService(id: number): Service | undefined {
  return readStore().services.find((s) => s.id === id);
}

/**
 * HU-10 — persists edits through `PUT /api/services/{id}`.
 *
 * The endpoint is a full replace, so every field is filled from the cached
 * record unless the patch overrides it. A local mutation is only kept when
 * the network is unreachable (`ApiError.status === 0`); real 4xx responses
 * (validation, ownership, missing resource) are surfaced to the caller.
 */
export async function updateMyService(
  id: number,
  patch: ServiceUpdate,
  token: string
): Promise<Service> {
  const current = getMyService(id);
  if (!current) throw new Error("Service not found");

  // Offline-created records (negative id) never reached the server.
  if (current.id < 0) {
    const next: Service = { ...current, ...patch };
    upsertLocal(next, true);
    return next;
  }

  const payload: ServiceWritePayload = {
    nombre: patch.nombre ?? current.nombre,
    descripcion: patch.descripcion ?? current.descripcion ?? "",
    categoria: patch.categoria ?? current.categoria,
    duracion: patch.duracion ?? current.duracion,
    precio: patch.precio ?? current.precio,
    idRecursos: patch.idRecursos ?? current.idRecursos,
  };

  try {
    const updated = await updateService(id, payload, token);
    const merged: Service = { ...current, ...updated };
    upsertLocal(merged, false);
    return merged;
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) {
      const next: Service = { ...current, ...patch };
      upsertLocal(next, true);
      return next;
    }
    throw err;
  }
}

/** HU-11 — toggles active state; inactive services leave the public catalog. */
export function toggleServiceActive(id: number): Service {
  const current = getMyService(id);
  if (!current) throw new Error("Service not found");
  const next: Service = { ...current, activo: !current.activo };
  upsertLocal(next, true);
  return next;
}

/**
 * HU-11 — hides a service from the public catalog via
 * `PATCH /api/services/{id}/inactivate`.
 *
 * ⚠️ This is **one-way**. The backend exposes no re-activation endpoint, so a
 * service inactivated through the API cannot be restored. The UI must only
 * offer this on `activo` services and must not render a fake "Activate"
 * control that would silently revert on reload.
 */
export async function inactivateService(
  id: number,
  token: string
): Promise<Service> {
  const updated = await apiFetch<Service>(`/api/services/${id}/inactivate`, {
    method: "PATCH",
    token,
  });

  // Mirror locally so the catalog hides it without a reload.
  const current = getMyService(id);
  upsertLocal({ ...(current ?? updated), ...updated, activo: false }, true);
  return updated;
}

/**
 * Creates a service. Real POST first; when the API is unreachable
 * (status 0) the record is kept locally with a negative id so the whole
 * HU-07/10/11 flow stays demoable. Real API rejections are surfaced.
 */
export async function createMyService(
  data: CreateServiceInput,
  token: string
): Promise<Service> {
  try {
    const created = await createService(data, token);
    upsertLocal(created, false);
    return created;
  } catch (err) {
    if (err instanceof ApiError && err.status !== 0) throw err;
    const user = currentUser();
    const local: Service = {
      ...data,
      id: -Date.now(),
      idProveedor: user?.id ?? 0,
      activo: true,
    };
    upsertLocal(local, false);
    return local;
  }
}

/* ----------------------- Public catalog helpers ---------------------- */

/** Locally created services (API-down path) that must appear in the catalog. */
export function localCatalogAdditions(): Service[] {
  return readStore().services.filter((s) => s.id < 0 && s.activo);
}

/** Ids inactivated locally — the catalog hides these records. */
export function inactiveCatalogIds(): Set<number> {
  return new Set(
    readStore()
      .services.filter((s) => !s.activo)
      .map((s) => s.id)
  );
}
