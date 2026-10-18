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

/**
 * Error envelope emitted by the backend `GlobalExceptionHandler`.
 * Validation failures return `{ error: "Error de validación", fields: {...} }`
 * where `fields` maps a request field to its message.
 */
export interface ApiValidationError {
  error?: string;
  fields?: Record<string, string>;
}
