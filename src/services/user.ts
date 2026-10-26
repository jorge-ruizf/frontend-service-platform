/**
 * user.ts — real REST calls for the authenticated user profile (HU-02).
 *
 * Every call requires the caller to pass the session JWT; `apiFetch` turns it
 * into an `Authorization: Bearer <jwt>` header. The endpoint is role-guarded
 * server side (`@PreAuthorize("hasRole('PROVEEDOR')")`), so a client token
 * receives 403.
 */
import { apiFetch } from "./api";
import type {
  InactivarCuentaRequest,
  ProfileUpdateRequest,
  ProviderOnboardingRequest,
  UserProfileResponse,
} from "./types/api";

/** `GET /api/users/me` — full profile for the logged-in user. */
export function getMe(token: string): Promise<UserProfileResponse> {
  return apiFetch<UserProfileResponse>("/api/users/me", { token });
}

/**
 * `PUT /api/users/me/provider-onboarding` — HU-02.
 * Persists `idTipoProveedor`, `telefono` and `notasEspeciales` and returns the
 * updated profile with 200 OK.
 */
export function onboardProvider(
  payload: ProviderOnboardingRequest,
  token: string
): Promise<UserProfileResponse> {
  return apiFetch<UserProfileResponse>("/api/users/me/provider-onboarding", {
    method: "PUT",
    body: payload,
    token,
  });
}

/** `PUT /api/users/me` — partial profile update (personal info). */
export function updateMe(
  payload: ProfileUpdateRequest,
  token: string
): Promise<UserProfileResponse> {
  return apiFetch<UserProfileResponse>("/api/users/me", {
    method: "PUT",
    body: payload,
    token,
  });
}

/**
 * `PATCH /api/users/me/inactivate` — HU-06.
 *
 * The backend blocks deactivation while the user has active reservations
 * (as client or provider) and returns `400` with an explanatory message.
 * On success the account becomes INACTIVA and the JWT is rejected by the
 * security filter, so the caller must clear the session immediately.
 */
export function inactivateMe(
  token: string
): Promise<{ message: string }> {
  const payload: InactivarCuentaRequest = { confirmar: true };
  return apiFetch<{ message: string }>("/api/users/me/inactivate", {
    method: "PATCH",
    body: payload,
    token,
  });
}
