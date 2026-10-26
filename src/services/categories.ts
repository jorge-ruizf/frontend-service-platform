/**
 * categories.ts — HU-07 service category management.
 *
 * Primary source: `GET /api/categories` (authenticated) and
 * `POST /api/categories` (provider/admin). The public catalog cannot call
 * `GET /api/categories` anonymously, so filter options there are still
 * derived from `GET /api/services`.
 *
 * Category names are also cached locally so the create-service datalist and
 * the provider page keep rendering when the backend is unreachable.
 */
import { apiFetch, ApiError } from "./api";
import type { CategoriaRequest, CategoriaResponse } from "./types/api";
import { STORAGE_KEYS, readJSON, writeJSON } from "./storage";
import { getServices, localCatalogAdditions } from "./services";

export interface Categoria {
  id: string;
  nombre: string;
  descripcion?: string;
  origen: "api" | "seed" | "local";
}

const STARTER_CATEGORIES = [
  "Hogar",
  "Belleza",
  "Tecnología",
  "Mudanzas",
  "Reparaciones",
  "Salud",
];

function pushUnique(map: Map<string, Categoria>, candidate: Categoria): void {
  const key = candidate.nombre.trim().toLowerCase();
  if (!key) return;
  if (!map.has(key)) map.set(key, candidate);
}

function localCreations(): Categoria[] {
  return readJSON<Categoria[]>(STORAGE_KEYS.categories, []);
}

/**
 * Categories known to the client, merged from:
 *   1. `GET /api/categories` (when a token is available),
 *   2. the category strings returned by `GET /api/services`,
 *   3. locally cached creations (offline fallback).
 */
export async function listCategories(
  token?: string | null
): Promise<Categoria[]> {
  const map = new Map<string, Categoria>();

  if (token) {
    try {
      const remote = await apiFetch<CategoriaResponse[]>("/api/categories", {
        token,
      });
      remote.forEach((c, i) =>
        pushUnique(map, {
          id: c.id !== undefined ? `api-${c.id}` : `api-${i}`,
          nombre: c.nombre || "",
          descripcion: c.descripcion,
          origen: "api",
        })
      );
    } catch (err) {
      // Network down → fall through to the cached sources below. Auth/role
      // errors also fall through: the page degrades instead of breaking.
      if (!(err instanceof ApiError) || err.status !== 0) {
        // Keep the cached catalog fallback; the page-level call decides
        // whether to surface the error.
      }
    }
  }

  try {
    const page = await getServices({ size: 100 });
    page.content.forEach((svc) =>
      pushUnique(map, {
        id: `svc-${svc.id}`,
        nombre: svc.categoria,
        origen: "seed",
      })
    );
  } catch {
    localCatalogAdditions().forEach((svc) =>
      pushUnique(map, {
        id: `local-svc-${svc.id}`,
        nombre: svc.categoria,
        origen: "seed",
      })
    );
    STARTER_CATEGORIES.forEach((nombre, i) =>
      pushUnique(map, {
        id: `seed-${i}`,
        nombre,
        origen: "seed",
      })
    );
  }

  localCreations().forEach((c) => pushUnique(map, c));

  return [...map.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function categoryNames(token?: string | null): Promise<string[]> {
  const cats = await listCategories(token);
  return cats.map((c) => c.nombre);
}

/**
 * HU-07 — `POST /api/categories`.
 *
 * Duplicate names are rejected by the backend with 400; that message is
 * propagated so the modal can show it. Only a network failure falls back to
 * the local store.
 */
export async function createCategory(
  nombre: string,
  token?: string | null
): Promise<Categoria> {
  const trimmed = nombre.trim();
  if (trimmed.length < 2) {
    throw new Error("Category name must be at least 2 characters.");
  }

  if (token) {
    try {
      const payload: CategoriaRequest = { nombre: trimmed };
      const created = await apiFetch<CategoriaResponse>("/api/categories", {
        method: "POST",
        body: payload,
        token,
      });
      return {
        id: created.id !== undefined ? `api-${created.id}` : `api-${Date.now()}`,
        nombre: created.nombre || trimmed,
        descripcion: created.descripcion,
        origen: "api",
      };
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 0) throw err;
    }
  }

  const cached = localCreations();
  if (cached.some((c) => c.nombre.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error("That category already exists.");
  }

  const created: Categoria = {
    id: `local-${Date.now()}`,
    nombre: trimmed,
    origen: "local",
  };
  cached.push(created);
  writeJSON(STORAGE_KEYS.categories, cached);
  return created;
}
