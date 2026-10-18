import type { ApiValidationError } from "./types/api";

const API_BASE = import.meta.env.PUBLIC_API_URL;

/** Error carrying the HTTP status so pages can special-case 401/404. */
export class ApiError extends Error {
  readonly status: number;
  /** Backend validation messages keyed by field (`{ fields: {...} }`). */
  readonly fields?: Record<string, string>;

  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

/**
 * Human-readable message for a failed API call. Backend validation errors
 * return `{ error, fields }`; prefer the first field message so the form
 * error box explains *which* value the server rejected.
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const firstField = err.fields ? Object.values(err.fields)[0] : undefined;
    return firstField || err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, token } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the API server", 0);
  }

  if (!res.ok) {
    const error = await res
      .json()
      .catch(() => ({ error: "Request failed" }) as ApiValidationError);
    throw new ApiError(error.error || `HTTP ${res.status}`, res.status, error.fields);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}
