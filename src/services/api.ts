import type { ApiValidationError } from "./types/api";

const API_BASE = import.meta.env.PUBLIC_API_URL;

/**
 * Render's free tier puts the API to sleep; the first request can take
 * 30-60 s while it wakes up. Without a timeout the UI would wait forever.
 */
const REQUEST_TIMEOUT_MS = 60_000;

/** Error carrying the HTTP status so pages can special-case 401/404/409. */
export class ApiError extends Error {
  readonly status: number;
  /** Backend validation messages keyed by field (`{ fields: {...} }`). */
  readonly fields?: Record<string, string>;
  /** Stable machine-readable code (`CONFLICT`, `FORBIDDEN`, ...). Sprint 3. */
  readonly errorCode?: string;
  /** Correlation id of the failed request, to quote to support. Sprint 3. */
  readonly traceId?: string;

  constructor(
    message: string,
    status: number,
    fields?: Record<string, string>,
    errorCode?: string,
    traceId?: string
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
    this.errorCode = errorCode;
    this.traceId = traceId;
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

/**
 * Same as `apiErrorMessage` but appends the trace id for 5xx errors, so a
 * tester can paste it in a bug report and the team can find the log line.
 */
export function apiErrorMessageWithTrace(err: unknown, fallback: string): string {
  const base = apiErrorMessage(err, fallback);
  if (err instanceof ApiError && err.traceId && err.status >= 500) {
    return `${base} (ref: ${err.traceId})`;
  }
  return base;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, token } = options;

  // NOTE: do NOT add custom headers (e.g. X-Trace-Id). The backend CORS
  // config only allows Authorization, Content-Type and Accept, so any other
  // header makes the browser's preflight fail.
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(
      "Cannot reach the API server. If it was idle, wait a few seconds and try again.",
      0
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const error = await res
      .json()
      .catch(() => ({ error: "Request failed" }) as ApiValidationError);
    throw new ApiError(
      error.error || `HTTP ${res.status}`,
      res.status,
      error.fields,
      error.errorCode,
      error.traceId
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}