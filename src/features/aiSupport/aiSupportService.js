// AI Support Assistant REST client. Mirrors the conventions of the other
// feature services (BASE_URL + authHeaders from services/apiClient).
//
// The role is never sent from here — the backend derives it from the token.

import { BASE_URL, authHeaders } from "../../services/apiClient";

async function parse(res, fallback) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || fallback);
  return data;
}

// Role-filtered FAQs + suggested prompts + provider availability.
export async function getFaqs(token) {
  const res = await fetch(`${BASE_URL}/api/ai-support/faqs`, { headers: authHeaders(token) });
  return parse(res, "Failed to load assistant");
}

export async function sendChat(token, { question, conversation_id }) {
  const res = await fetch(`${BASE_URL}/api/ai-support/chat`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ question, conversation_id }),
  });
  return parse(res, "Failed to get a response");
}

export async function getConversations(token) {
  const res = await fetch(`${BASE_URL}/api/ai-support/conversations`, { headers: authHeaders(token) });
  const data = await parse(res, "Failed to load conversations");
  return data.conversations || [];
}

export async function createConversation(token, title) {
  const res = await fetch(`${BASE_URL}/api/ai-support/conversations`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ title }),
  });
  const data = await parse(res, "Failed to start a conversation");
  return data.conversation;
}

export async function getHistory(token, conversationId) {
  const qs = conversationId ? `?conversation_id=${encodeURIComponent(conversationId)}` : "";
  const res = await fetch(`${BASE_URL}/api/ai-support/history${qs}`, { headers: authHeaders(token) });
  return parse(res, "Failed to load history");
}

export async function deleteConversation(token, id) {
  const res = await fetch(`${BASE_URL}/api/ai-support/conversations/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parse(res, "Failed to clear conversation");
}

// Reuses the EXISTING support_requests workflow (no duplicate ticket system).
export async function submitTicket(token, { description, context }) {
  const res = await fetch(`${BASE_URL}/api/ai-support/tickets`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ description, context }),
  });
  return parse(res, "Failed to submit ticket");
}

// ---- Super Admin knowledge-base management -------------------------------

export async function getAdminFaqs(token) {
  const res = await fetch(`${BASE_URL}/api/ai-support/admin/faqs`, { headers: authHeaders(token) });
  const data = await parse(res, "Failed to load knowledge base");
  return data.faqs || [];
}

export async function createFaq(token, payload) {
  const res = await fetch(`${BASE_URL}/api/ai-support/admin/faqs`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await parse(res, "Failed to create FAQ");
  return data.faq;
}

export async function updateFaq(token, id, payload) {
  const res = await fetch(`${BASE_URL}/api/ai-support/admin/faqs/${id}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await parse(res, "Failed to update FAQ");
  return data.faq;
}

export async function deleteFaq(token, id) {
  const res = await fetch(`${BASE_URL}/api/ai-support/admin/faqs/${id}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return parse(res, "Failed to delete FAQ");
}
