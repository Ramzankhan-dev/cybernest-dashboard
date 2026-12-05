// Live Chat REST client. Mirrors the conventions used by the other feature
// services (BASE_URL + authHeaders from services/apiClient).

import { BASE_URL, authHeaders } from "../../services/apiClient";

export async function getConversations(token) {
  const res = await fetch(`${BASE_URL}/api/chat/conversations`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load conversations");
  return data.conversations || [];
}

export async function getUnreadCount(token) {
  const res = await fetch(`${BASE_URL}/api/chat/unread-count`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load unread count");
  return data;
}

export async function getMessages(token, conversationId, { beforeId, limit = 30 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (beforeId) params.set("before_id", String(beforeId));
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}/messages?${params}`, {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load messages");
  return data;
}

export async function sendMessage(token, conversationId, body) {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ body }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to send message");
  return data.message;
}

export async function markConversationRead(token, conversationId) {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}/read`, {
    method: "POST",
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to mark as read");
  return data;
}

// Returns { online_user_ids, participant_ids } for the conversation (both
// server-filtered to the participants the caller is allowed to see).
export async function getPresence(token, conversationId) {
  const qs = conversationId ? `?conversation_id=${encodeURIComponent(conversationId)}` : "";
  const res = await fetch(`${BASE_URL}/api/chat/participants/presence${qs}`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load presence");
  return data;
}

// Super Admin only.
export async function getSuperAdminConversations(token) {
  const res = await fetch(`${BASE_URL}/api/chat/superadmin/organizations`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load organizations");
  return data.conversations || [];
}

export async function openSuperAdminConversation(token, orgAdminId) {
  const res = await fetch(`${BASE_URL}/api/chat/superadmin/conversations`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ organization_admin_id: orgAdminId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to open conversation");
  return data.conversation;
}

// { [userId]: avatarDataUrl | null } for everyone in the conversation.
export async function getConversationAvatars(token, conversationId) {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${encodeURIComponent(conversationId)}/avatars`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load profile pictures");
  return data.avatars || {};
}

// Organization Admin only: Department Managers of their own organization.
export async function getDirectManagers(token) {
  const res = await fetch(`${BASE_URL}/api/chat/direct/managers`, { headers: authHeaders(token) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load managers");
  return data.managers || [];
}

// Organization Admin only: open (or create) a direct chat with one manager.
export async function openDirectConversation(token, managerId) {
  const res = await fetch(`${BASE_URL}/api/chat/direct/conversations`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ manager_id: managerId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to open conversation");
  return data.conversation;
}
