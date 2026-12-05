// Admin alert API client — the in-dashboard notification bell / inbox.
//
// Separate from notificationService.js, which drives the existing
// device-facing announcement module. Every call here hits
// /api/admin-notifications, which is scoped server-side to the caller's
// own recipient id (multi-tenant isolation is enforced on the backend).

import { BASE_URL, authHeaders } from "../../services/apiClient";

export async function getAlerts(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE_URL}/api/admin-notifications?${qs}`, {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load notifications");
  return data; // { notifications, unread_count, total, page, limit }
}

export async function getUnreadAlertCount(token) {
  const res = await fetch(`${BASE_URL}/api/admin-notifications/unread-count`, {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load unread count");
  return data.unread_count || 0;
}

export async function markAlertRead(token, id) {
  const res = await fetch(`${BASE_URL}/api/admin-notifications/${id}/read`, {
    method: "PATCH",
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to mark notification as read");
  return data;
}

export async function markAllAlertsRead(token) {
  const res = await fetch(`${BASE_URL}/api/admin-notifications/read-all`, {
    method: "PATCH",
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to mark all as read");
  return data;
}

export async function deleteAlert(token, id) {
  const res = await fetch(`${BASE_URL}/api/admin-notifications/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to delete notification");
  return data;
}
