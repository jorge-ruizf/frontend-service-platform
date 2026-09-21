import { apiFetch } from "./api";

interface LoginRequest {
  correo: string;
  password: string;
}

interface LoginResponse {
  jwt: string;
  idUsuario: number;
  nombre: string;
  correo: string;
  rol: string;
}

interface RegisterRequest {
  nombre: string;
  correo: string;
  password: string;
  idRol: number;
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
