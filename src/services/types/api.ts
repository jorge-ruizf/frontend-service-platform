/**
 * types/api.ts — TypeScript mirrors of the live OpenAPI 3.1 schemas.
 *
 * Hand-maintained against the running backend
 * (`GET http://localhost:8080/v3/api-docs`, browsable at
 * `http://localhost:8080/swagger-ui/index.html`).
 *
 * ── OpenAPI codegen placeholder ────────────────────────────────────────────
 * These interfaces are written by hand today so HU-02 could ship without a
 * build-time schema dependency. When the backend contract is frozen they can
 * be replaced by generated output, e.g.:
 *
 *   npx openapi-typescript http://localhost:8080/v3/api-docs \
 *     -o src/services/types/generated-api.ts
 *
 * Then re-export the generated `components["schemas"][...]` types under the
 * names below so `src/services/user.ts` and the pages keep compiling
 * unchanged. Until then, keep the shapes in sync with the spec by hand.
 * ──────────────────────────────────────────────────────────────────────────
 */

/** `RoleResponse` — referenced by `UserProfileResponse.role`. */
export interface RoleResponse {
  idRol: number;
  nombre: string;
}

/**
 * `UserProfileResponse` — returned by `GET /api/users/me`,
 * `PUT /api/users/me`, `PUT /api/users/me/provider-onboarding`.
 */
export interface UserProfileResponse {
  idUsuario?: number;
  nombre?: string;
  apellido?: string;
  correo?: string;
  telefono?: string;
  idCiudad?: number;
  idTipoDocumento?: number;
  numeroDocumento?: string;
  /** HU-02 — provider specialty is a numeric catalog id, not free text. */
  idTipoProveedor?: number;
  /** HU-02 — optional free-text notes (max 255 chars). */
  notasEspeciales?: string;
  estadoCuenta?: string;
  role?: RoleResponse;
}

/**
 * `ProviderOnboardingRequest` — body of
 * `PUT /api/users/me/provider-onboarding`.
 * `idTipoProveedor` and `telefono` are required (`@NotNull` / `@NotBlank`).
 */
export interface ProviderOnboardingRequest {
  idTipoProveedor: number;
  telefono: string;
  notasEspeciales?: string;
}

/**
 * `ProfileUpdateRequest` — body of `PUT /api/users/me`.
 * Partial update: only non-null fields are written.
 */
export interface ProfileUpdateRequest {
  nombre?: string;
  apellido?: string;
  telefono?: string;
  idCiudad?: number;
  idTipoDocumento?: number;
  numeroDocumento?: string;
  notasEspeciales?: string;
}

/* ── HU-12 · weekly schedules ────────────────────────────────────────────── */

/**
 * `HorarioRequest` — one entry of the array sent to
 * `POST /api/schedules/service/{serviceId}`.
 *
 * The endpoint takes a **List** and performs a *full replace*: it deletes
 * every existing row for the service, then inserts the ones you send. Saving
 * a flattened week would therefore destroy split shifts, so the frontend
 * model must carry **multiple ranges per weekday**.
 *
 * Weekdays are ISO-8601 (1 = Lunes … 7 = Domingo). Times are "HH:mm".
 */
export interface HorarioRequest {
  idDiaSemana: number;
  horaInicio: string;
  horaFin: string;
}

/**
 * `HorarioResponse` — returned by `GET`/`POST /api/schedules/service/{id}`.
 * Times arrive serialised as "HH:mm:ss"; normalise with `hhmm()`.
 */
export interface HorarioResponse {
  idHorario?: number;
  idDiaSemana?: number;
  nombreDia?: string;
  horaInicio?: string;
  horaFin?: string;
  idServicio?: number;
}

/* ── HU-13 · spot blocks ─────────────────────────────────────────────────── */

/**
 * `BloqueoRequest` — body of `POST /api/blocks/provider`.
 * `horaInicio`/`horaFin` must be **both** present or **both** absent; absent
 * blocks the whole day. `fecha` cannot be in the past.
 */
export interface BloqueoRequest {
  fecha: string;
  horaInicio?: string;
  horaFin?: string;
  motivo: string;
}

/**
 * `BloqueoResponse` — element of `GET /api/blocks/provider`. The list only
 * contains blocks dated today or later, so past blocks never reappear.
 */
export interface BloqueoResponse {
  idBloqueo?: number;
  idUsuarioProveedor?: number;
  fecha?: string;
  horaInicio?: string;
  horaFin?: string;
  motivo?: string;
}

/* ── HU-10 / HU-14 · reservations ────────────────────────────────────────── */

/**
 * `ReservaRequest` — body of `POST /api/reservations` (CLIENTE only).
 *
 * ⚠️ `fechaInicio` is a **time-only** "HH:mm" string. The `Reservas` table
 * stores a `LocalTime`, so a booking has **no date component** — availability
 * and the agenda therefore cannot be grouped by day from the API alone.
 */
export interface ReservaRequest {
  idServicio: number;
  fechaInicio: string;
}

/**
 * `ReservaResponse` — returned by `POST /api/reservations` and
 * `GET /api/reservations/provider` (paged). Note the absence of `idServicio`,
 * `idProveedor` and any date. `estado` is one of `EstadoReserva`.
 */
export interface ReservaResponse {
  id?: number;
  servicioNombre?: string;
  clienteNombre?: string;
  clienteCorreo?: string;
  fechaInicio?: string;
  estado?: string;
}

/**
 * `EstadoReserva` — backend enum (`Reservas.estado_reserva`).
 * There is **no CONFIRMADA state**, so "confirm" cannot be represented.
 */
export type EstadoReserva = "ACTIVA" | "CANCELADA" | "COMPLETADA";

/* ── HU-11 · service activity ────────────────────────────────────────────── */

/**
 * `PATCH /api/services/{id}/inactivate` returns the updated service.
 * There is **no re-activation endpoint**, so the toggle is one-way.
 */
export interface ServicePatchResponse {
  id?: number;
  activo?: boolean;
}

/**
 * Error envelope emitted by the backend `GlobalExceptionHandler`.
 * Validation failures return `{ error: "Error de validación", fields: {...} }`
 * where `fields` maps a request field to its message.
 */
export interface ApiValidationError {
  error?: string;
  fields?: Record<string, string>;
}
