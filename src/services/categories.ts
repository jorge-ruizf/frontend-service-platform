/**
 * categories.ts — HU-07 service category management (mock store).
 * Categories are plain strings on the backend today, so the local list is
 * the source of truth for creation; names feed the <datalist> suggestions
 * on the create-service form and the category filter on the catalog.
 */
import { STORAGE_KEYS, readJSON, writeJSON } from "./storage";
import { localCatalogAdditions } from "./services";

export interface Categoria {
  id: string;
  nombre: string;
  origen: "seed" | "local";
  /** ISO timestamp; empty for built-in seeds. */
  creadaEn: string;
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

/** Seeds + names found in the local service store + user creations. */
export function listCategories(): Categoria[] {
  const map = new Map<string, Categoria>();

  STARTER_CATEGORIES.forEach((nombre, i) =>
    pushUnique(map, { id: `seed-${i}`, nombre, origen: "seed", creadaEn: "" })
  );

  localCatalogAdditions().forEach((svc, i) =>
    pushUnique(map, {
      id: `svc-${i}`,
      nombre: svc.categoria,
      origen: "seed",
      creadaEn: "",
    })
  );

  readJSON<Categoria[]>(STORAGE_KEYS.categories, []).forEach((c) =>
    pushUnique(map, c)
  );

  return [...map.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export function categoryNames(): string[] {
  return listCategories().map((c) => c.nombre);
}

/** HU-07 — throws when blank or duplicated (case-insensitive). */
export function createCategory(nombre: string): Categoria {
  const trimmed = nombre.trim();
  if (trimmed.length < 2) {
    throw new Error("Category name must be at least 2 characters.");
  }

  const exists = listCategories().some(
    (c) => c.nombre.toLowerCase() === trimmed.toLowerCase()
  );
  if (exists) {
    throw new Error("That category already exists.");
  }

  const created: Categoria = {
    id: `local-${Date.now()}`,
    nombre: trimmed,
    origen: "local",
    creadaEn: new Date().toISOString(),
  };
  const stored = readJSON<Categoria[]>(STORAGE_KEYS.categories, []);
  stored.push(created);
  writeJSON(STORAGE_KEYS.categories, stored);
  return created;
}
