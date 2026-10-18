import { apiFetch } from "./api";

export interface LoginRequest {
  correo: string;
  password: string;
}

export interface LoginResponse {
  jwt: string;
  idUsuario: number;
  nombre: string;
  correo: string;
  rol: string;
}

/**
 * Payload for POST /api/users/register.
 * Mandatory: nombre, correo, password (min 8 chars), idRol.
 * Optional: apellido, idTipoDocumento, numeroDocumento, telefono, idCiudad,
 * idTipoProveedor (only meaningful when idRol === 2 / provider).
 * Optional fields must be omitted from the payload when empty — the page
 * builder drops undefined keys so the backend receives null, not "".
 */
export interface RegisterRequest {
  nombre: string;
  correo: string;
  password: string;
  idRol: number;
  apellido?: string;
  idTipoDocumento?: number;
  numeroDocumento?: string;
  telefono?: string;
  idCiudad?: number;
  idTipoProveedor?: number;
}

interface Role {
  idRol: number;
  nombre: string;
}

export function login(data: LoginRequest) {
  return apiFetch<LoginResponse>("/api/auth/login", { method: "POST", body: data });
}

export function register(data: RegisterRequest) {
  return apiFetch<unknown>("/api/users/register", { method: "POST", body: data });
}

export function getRoles() {
  return apiFetch<Role[]>("/api/roles");
}
