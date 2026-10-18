/**
 * constants.ts
 * Hardcoded ID catalogs for Sprint 2 (no backend catalog endpoints yet).
 * Used by register, perfil, onboarding and agenda views. When the backend
 * exposes lookup endpoints these maps are the only place to replace.
 */

export interface CatalogItem {
  id: number;
  nombre: string;
}

/** idRol values accepted by POST /api/users/register. */
export const ROLES: CatalogItem[] = [
  { id: 1, nombre: "Cliente" },
  { id: 2, nombre: "Proveedor de Servicios" },
];

/** idTipoDocumento */
export const TIPOS_DOCUMENTO: CatalogItem[] = [
  { id: 1, nombre: "Cédula de Ciudadanía" },
  { id: 2, nombre: "Tarjeta de Identidad" },
  { id: 3, nombre: "Cédula de Extranjería" },
];

/** idCiudad */
export const CIUDADES: CatalogItem[] = [
  { id: 1, nombre: "Medellín" },
  { id: 2, nombre: "Bogotá" },
  { id: 3, nombre: "Cali" },
  { id: 4, nombre: "Barranquilla" },
  { id: 5, nombre: "Cartagena" },
];

/** idTipoProveedor — shown only when idRol === 2. */
export const TIPOS_PROVEEDOR: CatalogItem[] = [
  { id: 1, nombre: "Dentista" },
  { id: 2, nombre: "Barbero" },
  { id: 3, nombre: "Plomero" },
  { id: 4, nombre: "Servicios Varios" },
  { id: 5, nombre: "Mudanzas" },
  { id: 6, nombre: "Electricista" },
  { id: 7, nombre: "Ensamblador de muebles" },
  { id: 8, nombre: "Sustitución en colas o filas" },
  { id: 9, nombre: "Reparador" },
  { id: 10, nombre: "Carpintero" },
  { id: 11, nombre: "Cerrajero" },
  { id: 12, nombre: "Peluquero" },
  { id: 13, nombre: "Manicurista" },
];

/**
 * Weekday numbering follows ISO-8601: 1 = Lunes … 7 = Domingo.
 * `weekdayOf()` in utils/dates.ts returns the same range.
 */
export const DIAS_SEMANA: { dia: number; nombre: string; corto: string }[] = [
  { dia: 1, nombre: "Lunes", corto: "Mon" },
  { dia: 2, nombre: "Martes", corto: "Tue" },
  { dia: 3, nombre: "Miércoles", corto: "Wed" },
  { dia: 4, nombre: "Jueves", corto: "Thu" },
  { dia: 5, nombre: "Viernes", corto: "Fri" },
  { dia: 6, nombre: "Sábado", corto: "Sat" },
  { dia: 7, nombre: "Domingo", corto: "Sun" },
];

export function labelOf(list: CatalogItem[], id?: number | null): string {
  if (id === undefined || id === null) return "";
  return list.find((item) => item.id === id)?.nombre || "";
}
