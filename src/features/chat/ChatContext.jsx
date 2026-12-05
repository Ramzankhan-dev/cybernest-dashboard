// Live Chat state + real-time transport.
//
// Owns one Socket.IO connection for the signed-in administrator, the
// conversation list, the open conversation's messages, typing/presence and
// the unread badge. Mounted once in MainLayout so the sidebar badge and the
// chat page always agree.
//
// Security note: this context never decides who may read what — it only
// renders what the backend already authorized. Every room join and every
// fetch is validated server-side.

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { io } from "socket.io-client";
import { BASE_URL } from "../../services/apiClient";
import { ROLES, getRoleName } from "../../config/roles";
import { playAlertSound, showDesktopNotification } from "../../utils/notificationSound";
import * as chatApi from "./chatService";
import { uploadAttachment } from "./chatAttachments";

const ChatContext = createContext(null);

const TYPING_TIMEOUT_MS = 4000;

function canUseChat(user) {
  const role = getRoleName(user);
  return role === ROLES.SUPER_ADMIN || role === ROLES.ORG_ADMIN || role === ROLES.DEPT_MANAGER;
}

function soundKey(user) {
  return `cybernest_chat_sound_${user && user.id ? user.id : "anon"}`;
}

function readSoundPref(user) {
  try {
    const raw = window.localStorage.getItem(soundKey(user));
    if (raw === null) return true; // chat sound defaults ON
    return raw === "true";
  } catch {
    return true;
  }
}

export function ChatProvider({ token, user, onNavigate, children }) {
  const enabled = !!token && canUseChat(user);
  const isSuperAdmin = getRoleName(user) === ROLES.SUPER_ADMIN;

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);

  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [typingUsers, setTypingUsers] = useState({});
  // Presence for the OPEN conversation only: who is a peer, and which of
  // those peers is currently online. Kept deliberately scoped so the header
  // never shows a peer from another conversation as online.
  const [peerIds, setPeerIds] = useState(() => new Set());
  const [peerOnlineIds, setPeerOnlineIds] = useState(() => new Set());
  // Every online chat user (system-wide), used for the list presence dots.
  const [onlineUserIds, setOnlineUserIds] = useState(() => new Set());
  const [peerReadAt, setPeerReadAt] = useState(null);
  // userId -> ISO "last seen" for peers of the open conversation.
  const [peerLastSeen, setPeerLastSeen] = useState({});
  // Is any Super Admin online? (green dot beside "Super Admin" for Org Admins)
  const [superAdminOnline, setSuperAdminOnline] = useState(false);
  // In-app banner for an incoming message the user is not currently reading.
  const [incoming, setIncoming] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(() => readSoundPref(user));
  // Profile pictures of the people in the open conversation: { userId: url|null }.
  const [avatars, setAvatars] = useState({});
  const avatarsRef = useRef({});
  const conversationsRef = useRef([]);
  avatarsRef.current = avatars;
  conversationsRef.current = conversations;

  const socketRef = useRef(null);
  const activeIdRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const typingTimersRef = useRef({});
  const oldestIdRef = useRef(null);
  const peerIdsRef = useRef(new Set());
  const tempCounterRef = useRef(0);
  const messagesRef = useRef([]);
  const incomingTimerRef = useRef(null);
  // tempId -> { file, caption } so a failed upload can be retried.
  const pendingFilesRef = useRef(new Map());

  // The unread badge is derived, so it can never drift from the list.
  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [conversations]
  );

  activeIdRef.current = activeConversationId;
  messagesRef.current = messages;
  peerIdsRef.current = peerIds;

  // Kept in a ref so socket handlers always see the latest value without
  // tearing down the connection when the preference changes.
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const loadAvatars = useCallback(async (conversationId) => {
    try {
      const map = await chatApi.getConversationAvatars(token, conversationId);
      setAvatars((prev) => ({ ...prev, ...map }));
    } catch {
      // Non-fatal — initials are shown instead.
    }
  }, [token]);

  // Super Admin sees every Organization Admin as a private conversation;
  // everyone else gets their own authorized list from /conversations.
  const refreshConversations = useCallback(async () => {
    if (!enabled) return [];
    try {
      let list;
      if (isSuperAdmin) {
        const rows = await chatApi.getSuperAdminConversations(token);
        list = rows.map((c) => ({
          id: c.conversation_id,
          conversation_type: "superadmin_private",
          organization_id: c.organization_id,
          organization_name: c.organization_name,
          owner_user_id: c.org_admin_id,
          owner_name: c.org_admin_name,
          owner_avatar_url: c.org_admin_avatar_url || null,
          title: c.org_admin_name,
          last_message_at: c.last_message_at,
          last_message_preview: c.last_message_preview,
          last_sender_name: c.last_sender_name,
          unread_count: c.unread_count || 0,
        }));
      } else {
        list = await chatApi.getConversations(token);
      }
      setConversations(list);
      setError("");
      return list;
    } catch (err) {
      setError(err.message);
      return [];
    }
  }, [enabled, token, isSuperAdmin]);

  // ---- socket lifecycle -----------------------------------------------------
  useEffect(() => {
    if (!enabled) return undefined;

    setLoading(true);
    refreshConversations().finally(() => setLoading(false));

    const socket = io(BASE_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1500,
    });
    socketRef.current = socket;

    const appendMessage = (message) => {
      if (!message || seenIdsRef.current.has(message.id)) return;
      seenIdsRef.current.add(message.id);
      setMessages((prev) => {
        // Own message echoed by the socket: swap the optimistic bubble.
        if (message.sender_id === user.id) {
          const idx = prev.findIndex((m) => m.pending && m.body === message.body && !!m.attachment === !!message.attachment);
          if (idx !== -1) {
            const next = prev.slice();
            next[idx] = message;
            return next;
          }
        }
        return [...prev, message];
      });
    };

    const markActiveRead = async () => {
      const id = activeIdRef.current;
      if (!id) return;
      try {
        await chatApi.markConversationRead(token, id);
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread_count: 0 } : c)));
      } catch {
        // Non-fatal — the badge self-corrects on the next refresh.
      }
    };

    socket.on("connect", () => {
      setConnected(true);
      // Re-join the open conversation after a reconnect.
      if (activeIdRef.current) socket.emit("conversation:join", { conversationId: activeIdRef.current });
      // Seed the system-wide online list (for the list presence dots).
      chatApi.getPresence(token)
        .then((p) => {
          setOnlineUserIds(new Set(p.online_user_ids || []));
          setSuperAdminOnline(!!p.super_admin_online);
        })
        .catch(() => {});
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));

    // New message in a conversation room we're currently viewing.
    // The backend emits the message object directly for this event.
    socket.on("chat:message", (message) => {
      if (!message || message.conversation_id !== activeIdRef.current) return;
      appendMessage(message);
      if (message.sender_id !== user.id) markActiveRead();
      // A sender we have no picture entry for yet (e.g. just joined).
      if (!(message.sender_id in avatarsRef.current)) loadAvatars(message.conversation_id);
    });

    // Ping for every recipient — fires for open AND closed conversations so
    // the list preview, unread badge, sound and notification are always right.
    socket.on("chat:notify", ({ conversationId, message }) => {
      if (!message || message.sender_id === user.id) return;
      const isOpen = conversationId === activeIdRef.current;
      // A conversation we have not seen yet (e.g. an Organization Admin just
      // opened a direct chat with this manager): reload the list so it appears.
      if (!conversationsRef.current.some((c) => c.id === conversationId)) refreshConversations();
      const tabHidden = typeof document !== "undefined" && (document.hidden || !document.hasFocus());

      setConversations((prev) => prev.map((c) => (
        c.id === conversationId
          ? {
            ...c,
            // Open + visible conversations are read instantly, so no badge.
            unread_count: isOpen && !tabHidden ? 0 : (c.unread_count || 0) + 1,
            last_message_preview: message.body,
            last_sender_name: message.sender_name,
            last_message_at: message.created_at,
          }
          : c
      )));

      // Sound for every incoming message (even in the open chat).
      if (soundEnabledRef.current) playAlertSound("High");

      // Visible notification when the person is not reading this exact chat.
      if (!isOpen || tabHidden) {
        const text = String(message.body || "").slice(0, 120);
        setIncoming({ conversationId, body: text, at: Date.now() });
        clearTimeout(incomingTimerRef.current);
        incomingTimerRef.current = setTimeout(() => setIncoming(null), 5000);
        if (tabHidden) {
          showDesktopNotification("New message", text, () => { /* focus handled by helper */ });
        }
      }
    });

    socket.on("typing", ({ conversationId, userId, name, isTyping }) => {
      if (conversationId !== activeIdRef.current || userId === user.id) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) next[userId] = name || "Someone";
        else delete next[userId];
        return next;
      });
      clearTimeout(typingTimersRef.current[userId]);
      if (isTyping) {
        typingTimersRef.current[userId] = setTimeout(() => {
          setTypingUsers((prev) => {
            const next = { ...prev };
            delete next[userId];
            return next;
          });
        }, TYPING_TIMEOUT_MS);
      }
    });

    socket.on("chat:presence", ({ userId, online, isSuperAdmin: peerIsSuper, lastSeenAt }) => {
      if (peerIsSuper) setSuperAdminOnline(!!online);
      if (!online && lastSeenAt) {
        setPeerLastSeen((prev) => ({ ...prev, [userId]: lastSeenAt }));
      }
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        if (online) next.add(userId); else next.delete(userId);
        return next;
      });
      if (!peerIdsRef.current.has(userId)) return;
      setPeerOnlineIds((prev) => {
        const next = new Set(prev);
        if (online) next.add(userId); else next.delete(userId);
        return next;
      });
    });

    // A peer read the open conversation — advance the "Seen" marker.
    socket.on("chat:read", ({ conversationId, readAt }) => {
      if (conversationId !== activeIdRef.current) return;
      setPeerReadAt(readAt || new Date().toISOString());
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      clearTimeout(incomingTimerRef.current);
      Object.values(typingTimersRef.current).forEach(clearTimeout);
      typingTimersRef.current = {};
      setConnected(false);
    };
  }, [enabled, token, user.id, refreshConversations]);

  // Unread count in the browser tab title, e.g. "(2) CyberNest".
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = unreadTotal > 0 ? `(${unreadTotal}) ${base}` : base;
    return () => { document.title = base; };
  }, [unreadTotal]);

  // Release any local image previews still held by pending uploads.
  useEffect(() => () => {
    pendingFilesRef.current.forEach((entry) => { if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl); });
    pendingFilesRef.current.clear();
  }, []);

  // ---- public actions -------------------------------------------------------

  const openConversation = useCallback(async (conversationId) => {
    if (!conversationId) return;
    activeIdRef.current = conversationId;
    setActiveConversationId(conversationId);
    setTypingUsers({});
    setMessages([]);
    setHasMore(false);
    setMessagesLoading(true);
    setPeerReadAt(null);
    setPeerIds(new Set());
    peerIdsRef.current = new Set();
    setPeerOnlineIds(new Set());
    setPeerLastSeen({});
    seenIdsRef.current = new Set();
    oldestIdRef.current = null;

    const socket = socketRef.current;
    if (socket) socket.emit("conversation:join", { conversationId });
    loadAvatars(conversationId);

    try {
      const [data, presence] = await Promise.all([
        chatApi.getMessages(token, conversationId, { limit: 30 }),
        chatApi.getPresence(token, conversationId).catch(() => null),
      ]);
      data.messages.forEach((m) => seenIdsRef.current.add(m.id));
      setMessages(data.messages);
      setHasMore(!!data.has_more);
      setPeerReadAt(data.others_last_read_at || null);
      oldestIdRef.current = data.oldest_id || (data.messages[0] ? data.messages[0].id : null);

      if (presence) {
        const peers = new Set((presence.participant_ids || []).filter((id) => id !== user.id));
        const online = new Set((presence.online_user_ids || []).filter((id) => peers.has(id)));
        peerIdsRef.current = peers;
        setPeerIds(peers);
        setPeerOnlineIds(online);
        setPeerLastSeen(presence.last_seen || {});
      }

      try {
        await chatApi.markConversationRead(token, conversationId);
        setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)));
      } catch {
        // Non-fatal.
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setMessagesLoading(false);
    }
  }, [token, user.id, loadAvatars]);

  const leaveConversation = useCallback(() => {
    const socket = socketRef.current;
    if (socket && activeIdRef.current) socket.emit("conversation:leave", { conversationId: activeIdRef.current });
    activeIdRef.current = null;
    setActiveConversationId(null);
    setMessages([]);
    setTypingUsers({});
    setPeerReadAt(null);
    setPeerIds(new Set());
    peerIdsRef.current = new Set();
    setPeerOnlineIds(new Set());
    setPeerLastSeen({});
  }, []);

  const loadOlderMessages = useCallback(async () => {
    const id = activeIdRef.current;
    if (!id || !oldestIdRef.current) return;
    setMessagesLoading(true);
    try {
      const data = await chatApi.getMessages(token, id, { beforeId: oldestIdRef.current, limit: 30 });
      data.messages.forEach((m) => seenIdsRef.current.add(m.id));
      setMessages((prev) => [...data.messages, ...prev]);
      setHasMore(!!data.has_more);
      if (data.oldest_id) oldestIdRef.current = data.oldest_id;
    } catch (err) {
      setError(err.message);
    } finally {
      setMessagesLoading(false);
    }
  }, [token]);

  // Optimistic send: the bubble appears the instant Enter is pressed and is
  // swapped for the server copy (with the real timestamp) when it arrives.
  const deliver = useCallback(async (id, tempId, text) => {
    try {
      const message = await chatApi.sendMessage(token, id, text);
      if (activeIdRef.current === id) {
        setMessages((prev) => {
          const alreadyThere = prev.some((m) => m.id === message.id);
          if (alreadyThere) return prev.filter((m) => m.id !== tempId);
          return prev.map((m) => (m.id === tempId ? message : m));
        });
        seenIdsRef.current.add(message.id);
      }
      setConversations((prev) => prev.map((c) => (
        c.id === id
          ? { ...c, last_message_preview: message.body, last_sender_name: message.sender_name, last_message_at: message.created_at }
          : c
      )));
      return message;
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)));
      throw err;
    }
  }, [token]);

  const sendMessage = useCallback((body) => {
    const id = activeIdRef.current;
    if (!id) return Promise.resolve();
    const text = (body || "").trim();
    if (!text) return Promise.resolve();
    const socket = socketRef.current;
    if (socket) socket.emit("typing", { conversationId: id, isTyping: false });

    tempCounterRef.current += 1;
    const tempId = `tmp-${Date.now()}-${tempCounterRef.current}`;
    setMessages((prev) => [...prev, {
      id: tempId,
      conversation_id: id,
      sender_id: user.id,
      sender_name: user.name,
      body: text,
      created_at: new Date().toISOString(),
      pending: true,
    }]);
    return deliver(id, tempId, text).catch(() => {});
  }, [user.id, user.name, deliver]);

  // Upload a file as its own message. Mirrors the optimistic text send: the
  // bubble shows instantly (with a local preview) and is swapped for the
  // server copy when the upload finishes.
  const deliverFile = useCallback(async (id, tempId, file, caption) => {
    try {
      const message = await uploadAttachment(token, id, file, caption);
      const entry = pendingFilesRef.current.get(tempId);
      if (entry && entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      pendingFilesRef.current.delete(tempId);

      if (activeIdRef.current === id) {
        setMessages((prev) => {
          const alreadyThere = prev.some((m) => m.id === message.id);
          if (alreadyThere) return prev.filter((m) => m.id !== tempId);
          return prev.map((m) => (m.id === tempId ? message : m));
        });
        seenIdsRef.current.add(message.id);
      }
      setConversations((prev) => prev.map((c) => (
        c.id === id
          ? { ...c, last_message_preview: message.body, last_sender_name: message.sender_name, last_message_at: message.created_at }
          : c
      )));
      return message;
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true, error: err.message } : m)));
      throw err;
    }
  }, [token]);

  const sendAttachment = useCallback((file, caption = "", previewUrl = null) => {
    const id = activeIdRef.current;
    if (!id || !file) return Promise.resolve();
    const text = (caption || "").trim();

    tempCounterRef.current += 1;
    const tempId = `tmp-${Date.now()}-${tempCounterRef.current}`;
    pendingFilesRef.current.set(tempId, { file, caption: text, previewUrl });
    setMessages((prev) => [...prev, {
      id: tempId,
      conversation_id: id,
      sender_id: user.id,
      sender_name: user.name,
      body: text || `\u{1F4CE} ${file.name}`,
      created_at: new Date().toISOString(),
      pending: true,
      attachment: {
        id: null,
        file_name: file.name,
        size_bytes: file.size,
        local_url: previewUrl,
      },
    }]);
    return deliverFile(id, tempId, file, text).catch(() => {});
  }, [user.id, user.name, deliverFile]);

  const retryMessage = useCallback((tempId) => {
    const id = activeIdRef.current;
    const failed = messagesRef.current.find((m) => m.id === tempId);
    if (!id || !failed) return;
    setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, failed: false, pending: true, error: null } : m)));
    const fileEntry = pendingFilesRef.current.get(tempId);
    if (fileEntry) {
      deliverFile(id, tempId, fileEntry.file, fileEntry.caption).catch(() => {});
      return;
    }
    deliver(id, tempId, failed.body).catch(() => {});
  }, [deliver, deliverFile]);

  const setTyping = useCallback((isTyping) => {
    const socket = socketRef.current;
    const id = activeIdRef.current;
    if (socket && id) socket.emit("typing", { conversationId: id, isTyping: !!isTyping });
  }, []);

  const openSuperAdminConversation = useCallback(async (orgAdminId) => {
    const conversation = await chatApi.openSuperAdminConversation(token, orgAdminId);
    await refreshConversations();
    await openConversation(conversation.id);
    return conversation;
  }, [token, refreshConversations, openConversation]);

  // Organization Admin: start/open a direct chat with one Department Manager.
  const openDirectConversation = useCallback(async (managerId) => {
    const conversation = await chatApi.openDirectConversation(token, managerId);
    await refreshConversations();
    await openConversation(conversation.id);
    return conversation;
  }, [token, refreshConversations, openConversation]);

  const updateSoundEnabled = useCallback((value) => {
    setSoundEnabled(value);
    try { window.localStorage.setItem(soundKey(user), String(value)); } catch { /* ignore */ }
  }, [user]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const value = {
    enabled,
    token,
    isSuperAdmin,
    connected,
    loading,
    error,
    conversations,
    unreadTotal,
    activeConversation,
    activeConversationId,
    messages,
    messagesLoading,
    avatars,
    hasMore,
    typingUsers,
    peerIds,
    peerOnlineIds,
    peerLastSeen,
    superAdminOnline,
    incoming,
    dismissIncoming: () => setIncoming(null),
    retryMessage,
    onlineUserIds,
    peerReadAt,
    soundEnabled,
    setSoundEnabled: updateSoundEnabled,
    selectConversation: openConversation,
    leaveConversation,
    loadOlderMessages,
    sendMessage,
    sendAttachment,
    setTyping,
    refreshConversations,
    openSuperAdminConversation,
    openDirectConversation,
    loadDirectManagers: () => chatApi.getDirectManagers(token),
  };

  return (
    <ChatContext.Provider value={value}>
      {children}
      {incoming && (
        <button
          type="button"
          className="chat-toast"
          onClick={() => { setIncoming(null); if (onNavigate) onNavigate("chat"); }}
        >
          <span className="chat-toast-title">New message</span>
          <span className="chat-toast-body">{incoming.body}</span>
        </button>
      )}
    </ChatContext.Provider>
  );
}

export function useChat() {
  return useContext(ChatContext);
}
