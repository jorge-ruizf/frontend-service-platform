import { apiFetch } from "./api";
import type { NotificacionResponse } from "./types/api";

export interface NotificationsPage {
  content: NotificacionResponse[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

/**
 * HU-15 / HU-17 — `GET /api/notifications` (any authenticated role).
 * Newest first. `size` is capped at 50 by the backend.
 * There is no "mark as read" endpoint, so `leida` is informational only.
 */
export function getMyNotifications(page = 0, size = 10, token: string) {
  return apiFetch<NotificationsPage>(
    `/api/notifications?page=${page}&size=${size}`,
    { token }
  );
}