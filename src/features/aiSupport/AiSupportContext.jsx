// AI Support Assistant — panel state, conversation flow and persistence.
//
// Mounted once in MainLayout so the floating launcher and the panel share
// one source of truth. The provider never decides authorization: it only
// renders what the backend already authorized for the signed-in token.

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { ROLES, getRoleName, getRoleLabel } from "../../config/roles";
import * as api from "./aiSupportService";

const AiSupportContext = createContext(null);

const MAX_QUESTION_LENGTH = 1000;

function canUseAssistant(user) {
  const role = getRoleName(user);
  return role === ROLES.SUPER_ADMIN || role === ROLES.ORG_ADMIN || role === ROLES.DEPT_MANAGER;
}

function convKey(user) {
  return `cybernest_ai_conv_${user && user.id ? user.id : "anon"}`;
}

function readStoredConversationId(user) {
  try {
    const raw = window.localStorage.getItem(convKey(user));
    return raw ? parseInt(raw, 10) : null;
  } catch {
    return null;
  }
}

let tempCounter = 0;
function tempId() {
  tempCounter += 1;
  return `tmp-${Date.now()}-${tempCounter}`;
}

export function AiSupportProvider({ token, user, children }) {
  const enabled = !!token && canUseAssistant(user);
  const isSuperAdmin = getRoleName(user) === ROLES.SUPER_ADMIN;

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(() => (enabled ? readStoredConversationId(user) : null));
  const [sending, setSending] = useState(false);
  const [booting, setBooting] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [roleLabel, setRoleLabel] = useState("");
  const [error, setError] = useState("");
  const [lastFailed, setLastFailed] = useState(null);

  const bootstrappedRef = useRef(false);
  const bootstrappingRef = useRef(false);
  const sendingRef = useRef(false);
  const messagesEndRef = useRef(null);

  sendingRef.current = sending;

  const persistConversationId = useCallback((id) => {
    try {
      if (id) window.localStorage.setItem(convKey(user), String(id));
      else window.localStorage.removeItem(convKey(user));
    } catch {
      /* storage unavailable — conversation simply won't be restored */
    }
  }, [user]);

  // Load metadata (suggestions, provider availability) and, if a previous
  // conversation is stored for this user, restore its messages. A failed
  // bootstrap is retried the next time the panel is opened.
  const bootstrap = useCallback(async () => {
    if (!enabled || bootstrappedRef.current || bootstrappingRef.current) return;
    bootstrappingRef.current = true;
    setBooting(true);
    try {
      const meta = await api.getFaqs(token);
      setSuggestions(meta.suggested_prompts || []);
      setAiAvailable(!!meta.ai_available);
      setRoleLabel(getRoleLabel(user));

      const storedId = readStoredConversationId(user);
      if (storedId) {
        const history = await api.getHistory(token, storedId);
        if (history.conversation_id) {
          setConversationId(history.conversation_id);
          setMessages((history.messages || []).map((m) => ({
            id: m.id,
            role: m.sender_type === "user" ? "user" : "assistant",
            text: m.message_text,
            source: m.source,
            created_at: m.created_at,
          })));
        } else {
          persistConversationId(null);
        }
      }
      setError("");
      bootstrappedRef.current = true;
    } catch (err) {
      setError(err.message);
    } finally {
      bootstrappingRef.current = false;
      setBooting(false);
    }
  }, [enabled, token, user, persistConversationId]);

  // Bootstrap the moment the panel is first opened.
  useEffect(() => {
    if (open) bootstrap();
  }, [open, bootstrap]);

  // Keep the newest message in view.
  useEffect(() => {
    if (open && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, sending, open]);

  const ask = useCallback(async (question) => {
    const text = String(question || "").trim();
    if (!text || text.length > MAX_QUESTION_LENGTH) return;
    // Guard against double-submits (fast Enter presses / double clicks).
    if (sendingRef.current) return;

    const userMsgId = tempId();
    setMessages((prev) => [...prev, {
      id: userMsgId,
      role: "user",
      text,
      created_at: new Date().toISOString(),
    }]);
    setSending(true);
    setError("");
    setLastFailed(null);

    try {
      const res = await api.sendChat(token, { question: text, conversation_id: conversationId || undefined });
      if (res.conversation_id && res.conversation_id !== conversationId) {
        setConversationId(res.conversation_id);
        persistConversationId(res.conversation_id);
      }
      if (Array.isArray(res.suggestions) && res.suggestions.length) setSuggestions(res.suggestions);
      setMessages((prev) => [...prev, {
        id: res.message?.id || tempId(),
        role: "assistant",
        text: res.message?.message_text || "",
        source: res.source,
        notice: res.notice || null,
        created_at: res.message?.created_at || new Date().toISOString(),
      }]);
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === userMsgId ? { ...m, failed: true } : m)));
      setError(err.message);
      setLastFailed(text);
    } finally {
      setSending(false);
    }
  }, [token, conversationId, persistConversationId]);

  // Retry the last failed question: drop the failed bubble and re-ask.
  const retry = useCallback(() => {
    if (!lastFailed || sendingRef.current) return;
    const question = lastFailed;
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.failed);
      return idx === -1 ? prev : prev.filter((_, i) => i !== idx);
    });
    setLastFailed(null);
    setError("");
    ask(question);
  }, [lastFailed, ask]);

  // Start fresh: the backend lazily creates a conversation on the next question.
  const startNewConversation = useCallback(() => {
    if (sendingRef.current) return;
    setConversationId(null);
    persistConversationId(null);
    setMessages([]);
    setError("");
    setLastFailed(null);
  }, [persistConversationId]);

  // Clear the current conversation (caller confirms first).
  const clearConversation = useCallback(async () => {
    if (sendingRef.current) return;
    const id = conversationId;
    setMessages([]);
    setError("");
    setLastFailed(null);
    setConversationId(null);
    persistConversationId(null);
    if (id) {
      try {
        await api.deleteConversation(token, id);
      } catch {
        // Already gone / offline — local state is already cleared.
      }
    }
  }, [conversationId, token, persistConversationId]);

  const value = useMemo(() => ({
    enabled,
    isSuperAdmin,
    roleLabel,
    open,
    openPanel: () => setOpen(true),
    closePanel: () => setOpen(false),
    togglePanel: () => setOpen((v) => !v),
    messages,
    conversationId,
    sending,
    booting,
    suggestions,
    aiAvailable,
    error,
    lastFailed,
    messagesEndRef,
    ask,
    retry,
    startNewConversation,
    clearConversation,
  }), [
    enabled, isSuperAdmin, roleLabel, open, messages, conversationId, sending, booting,
    suggestions, aiAvailable, error, lastFailed, ask, retry, startNewConversation, clearConversation,
  ]);

  return <AiSupportContext.Provider value={value}>{children}</AiSupportContext.Provider>;
}

export function useAiSupport() {
  return useContext(AiSupportContext);
}
