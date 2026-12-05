// Current admin account: password change and profile picture.

import { BASE_URL, authHeaders } from "../../services/apiClient";

export async function changePassword(token, currentPassword, newPassword) {
  const res = await fetch(`${BASE_URL}/api/auth/change-password`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to change password");
  return data;
}

export async function getMyProfile(token) {
  const res = await fetch(`${BASE_URL}/api/auth/me`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load profile");
  return data;
}

export async function updateAvatar(token, image) {
  const res = await fetch(`${BASE_URL}/api/auth/avatar`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ image }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to update profile picture");
  return data;
}

export async function removeAvatar(token) {
  const res = await fetch(`${BASE_URL}/api/auth/avatar`, { method: "DELETE", headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to remove profile picture");
  return data;
}
