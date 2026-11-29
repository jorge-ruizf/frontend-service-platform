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

/* ── HU-14 · availability ────────────────────────────────────────────────── */

/**
 * `AvailabilityResponse` — returned by
 * `GET /api/availability?serviceId={id}&fecha=YYYY-MM-DD`.
 *
 * The endpoint is authenticated (any role) and is the authoritative source
 * for client slot availability: it combines the service schedule, provider
 * blocks and active reservations server-side.
 *
 * NOTE: `slots` are emitted at the service's listed `duracion` granularity
 * (e.g. one 300-minute block). The frontend renders each slot 1:1, keeping the
 * server's `horaInicio`/`horaFin` and state without any client-side
 * subdivision.
 */
export interface AvailabilityResponse {
  fecha?: string;
  idServicio?: number;
  duracionMinutos?: number;
  slots?: AvailabilitySlotResponse[];
}

/** Slots are serialised with `HH:mm:ss` times. */
export interface AvailabilitySlotResponse {
  horaInicio?: string;
  horaFin?: string;
  estado?: AvailabilitySlotEstado;
}

export type AvailabilitySlotEstado = "LIBRE" | "OCUPADA" | "BLOQUEADA";

/* ── HU-10 / HU-14 · reservations ────────────────────────────────────────── */

/**
 * `ReservaRequest` — body of `POST /api/reservations` (CLIENTE only).
 *
 * The backend converts `fecha` + `fechaInicio` to a Bogota-time `Instant`
 * before persisting, so both fields are mandatory.
 */
export interface ReservaRequest {
  idServicio: number;
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:mm (the backend also accepts HH:mm:ss) */
  fechaInicio: string;
}

/**
 * `ReservaResponse` — returned by `POST /api/reservations` and
 * `GET /api/reservations/provider` (paged). `fecha` and `fechaInicio` are
 * derived from the stored Instant in America/Bogota.
 */
export interface ReservaResponse {
  id?: number;
  servicioNombre?: string;
  clienteNombre?: string;
  clienteCorreo?: string;
  fecha?: string;
  fechaInicio?: string;
  estado?: string;
  valorAcordado?: number;
  duracionAcordada?: number;
}

/** `ReservaSummaryResponse` — `GET /api/clients/{id}/reservations`. */
export interface ReservaSummaryResponse {
  id?: number;
  servicioNombre?: string;
  fecha?: string;
  fechaInicio?: string;
  estado?: string;
}

/* ── HU-07 · categories ──────────────────────────────────────────────────── */

/**
 * `CategoriaResponse` — `GET/POST /api/categories`.
 * `GET` requires an authenticated session; `POST` is provider/admin only.
 */
export interface CategoriaResponse {
  id?: number;
  nombre?: string;
  descripcion?: string;
}

/** `CategoriaRequest` — body of `POST /api/categories`. */
export interface CategoriaRequest {
  nombre: string;
  descripcion?: string;
}

/* ── HU-06 · account deactivation ────────────────────────────────────────── */

/**
 * `InactivarCuentaRequest` — body of `PATCH /api/users/me/inactivate`.
 * The backend rejects the request with 400 when the account still has active
 * reservations. There is no reactivation endpoint.
 */
export interface InactivarCuentaRequest {
  confirmar: true;
}

/**
 * `EstadoReserva` — backend enum (`Reservas.estado_reserva`).
 * Sprint 3 (HU-15..HU-19) added CONFIRMADA, EN_PROCESO and NO_ASISTIO.
 * New reservations are created as ACTIVA.
 */
export type EstadoReserva =
  | "ACTIVA"
  | "CONFIRMADA"
  | "EN_PROCESO"
  | "COMPLETADA"
  | "CANCELADA"
  | "NO_ASISTIO";

/** Target states accepted by `PATCH /api/reservations/{id}/status` (HU-18). */
export type EstadoDestino = "CONFIRMADA" | "EN_PROCESO" | "COMPLETADA" | "NO_ASISTIO";

/** `ReservaRescheduleRequest` — body of `PATCH /api/reservations/{id}/reschedule` (HU-17). */
export interface ReservaRescheduleRequest {
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:mm */
  fechaInicio: string;
}

/** `ContactoResponse` — the other party of a reservation (HU-16). */
export interface ContactoResponse {
  /** "CLIENTE" or "PROVEEDOR": who the contact is. */
  rol?: string;
  nombre?: string;
  correo?: string;
  telefono?: string;
}

/** `MiReservaResponse` — one row of `GET /api/reservations/mine` (HU-16). */
export interface MiReservaResponse {
  id?: number;
  servicioNombre?: string;
  fecha?: string;
  fechaInicio?: string;
  duracionAcordada?: number;
  valorAcordado?: number;
  estado?: string;
  /** true when the reservation is active/confirmed and has not started yet. */
  pendiente?: boolean;
  contacto?: ContactoResponse;
}

/** `MisReservasResponse` — page of `GET /api/reservations/mine`. */
export interface MisReservasResponse {
  /** Filled only when the user has no reservations at all. */
  mensaje?: string | null;
  content: MiReservaResponse[];
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/* ── HU-15 / HU-17 · notifications ───────────────────────────────────────── */

export type TipoNotificacion =
  | "RESERVA_CONFIRMADA"
  | "NUEVA_RESERVA"
  | "RESERVA_REPROGRAMADA";

/** `NotificacionResponse` — element of `GET /api/notifications` (newest first). */
export interface NotificacionResponse {
  id?: number;
  tipo?: TipoNotificacion;
  mensaje?: string;
  /** ISO local date-time, e.g. "2026-11-28T10:15:00". */
  fecha?: string;
  /** Always false today: there is no "mark as read" endpoint. */
  leida?: boolean;
}

/* ── HU-20 / HU-21 · physical resources and capacity ─────────────────────── */

/** `RecursoRequest` — body of `POST /api/resources` (idProveedor: admin only). */
export interface RecursoRequest {
  nombre: string;
}

/** `RecursoResponse` — `GET /api/resources/mine`, `POST /api/resources`. */
export interface RecursoResponse {
  id?: number;
  nombre?: string;
  idProveedor?: number;
  activo?: boolean;
  servicios?: unknown[];
}

/** `AforoRequest` — body of `PATCH /api/services/{id}/aforo`. */
export interface AforoRequest {
  aforo: number;
}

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
  /** Sprint 3 — stable code: VALIDATION_ERROR, CONFLICT, FORBIDDEN, ... */
  errorCode?: string;
  /** Sprint 3 — correlation id (same value as the backend log lines). */
  traceId?: string;
  details?: Record<string, unknown> | null;
}