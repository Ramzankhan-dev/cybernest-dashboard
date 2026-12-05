// Header notification bell + dropdown panel (admin alerts).
//
// Reads everything from AdminAlertsContext — it never fetches on its own.
// Rendered only for roles that actually receive admin notifications.

import { useEffect, useRef, useState } from "react";
import { IconBell, IconCheck, IconTrash, IconX, IconMessage } from "../icons";
import { useAdminAlerts } from "../../features/notifications/AdminAlertsContext";
import { useChat } from "../../features/chat/ChatContext";
import { avatarContent, conversationDisplay } from "../../features/chat/chatUi";
import { priorityClass, eventLabel } from "../../features/notifications/alertUi";
import { formatRelativeTime } from "../../utils/formatters";

export function NotificationBell() {
  const alerts = useAdminAlerts();
  const chat = useChat();
  const [open, setOpen] = useState(false);
  const filter = "All"; // priority filter chips were removed; always show everything
  const [pulse, setPulse] = useState(false);
  const wrapRef = useRef(null);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    function onDown(e) { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); }
    function onKey(e) { if (e.key === "Escape") setOpen(false); }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Subtle animation burst when a critical notification arrives.
  useEffect(() => {
    if (!alerts.criticalPulse) return undefined;
    setPulse(true);
    const t = window.setTimeout(() => setPulse(false), 1700);
    return () => window.clearTimeout(t);
  }, [alerts.criticalPulse]);

  const chatEnabled = !!(chat && chat.enabled);
  if (!alerts.canReceiveAlerts && !chatEnabled) return null;

  const { notifications } = alerts;
  // Chat messages that are still unread, newest first.
  const chatUnread = chatEnabled
    ? (chat.conversations || [])
      .filter((c) => (c.unread_count || 0) > 0)
      .sort((a, b) => new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0))
    : [];
  const chatUnreadTotal = chatEnabled ? (chat.unreadTotal || 0) : 0;
  const unreadCount = alerts.unreadCount + chatUnreadTotal;
  const showChat = chatUnread.length > 0 && (filter === "All" || filter === "Unread");
  const filtered = notifications.filter((n) => {
    if (filter === "All") return true;
    if (filter === "Unread") return !n.is_read;
    return n.priority === filter;
  });

  return (
    <div className="notif-bell-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`notif-bell ${pulse ? "is-critical" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        title="Notifications"
      >
        <IconBell size={18} />
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
        {pulse && <span className="notif-ring" aria-hidden="true" />}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-panel-head">
            <div className="notif-panel-title">
              <strong>Notifications</strong>
              {unreadCount > 0 && <span className="notif-count-pill">{unreadCount} new</span>}
            </div>
            <div className="notif-head-actions">
              {alerts.unreadCount > 0 && (
                <button type="button" className="link-btn" onClick={() => alerts.markAllRead()}>Mark all read</button>
              )}
              <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close notifications">
                <IconX size={16} />
              </button>
            </div>
          </div>

          <div className="notif-list">
            {showChat && chatUnread.map((c) => {
              const display = conversationDisplay(c, { is_super_admin: chat.isSuperAdmin });
              return (
                <div key={`chat-${c.id}`} className="notif-item prio-chat unread">
                  <button
                    type="button"
                    className="notif-item-main"
                    onClick={() => { alerts.navigate("chat"); setOpen(false); }}
                  >
                    <span className="notif-item-top">
                      <span className="notif-prio-badge chat"><IconMessage size={11} /> Message</span>
                      <span className="notif-cat">{display.title}</span>
                      <span className="notif-time">{formatRelativeTime(c.last_message_at)}</span>
                    </span>
                    <span className="notif-item-title notif-chat-row">
                      <span className={`chat-avatar notif-chat-avatar ${display.avatarKind}`}>{avatarContent(display)}</span>
                      <span className="notif-chat-text">{c.last_message_preview || "New message"}</span>
                    </span>
                    <span className="notif-item-msg">{c.unread_count} unread {c.unread_count === 1 ? "message" : "messages"}</span>
                    <span className="notif-unread-dot" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            {filtered.length === 0 && !showChat && (
              <div className="notif-empty">
                <IconBell size={22} />
                <p>No notifications{filter !== "All" ? ` (${filter})` : ""}.</p>
              </div>
            )}
            {filtered.map((n) => (
              <div key={n.id} className={`notif-item prio-${priorityClass(n.priority)} ${n.is_read ? "read" : "unread"}`}>
                <button
                  type="button"
                  className="notif-item-main"
                  onClick={() => { alerts.openAlert(n); setOpen(false); }}
                >
                  <span className="notif-item-top">
                    <span className={`notif-prio-badge ${priorityClass(n.priority)}`}>{n.priority}</span>
                    <span className="notif-cat">{eventLabel(n.event_type)}</span>
                    <span className="notif-time">{formatRelativeTime(n.created_at)}</span>
                  </span>
                  <span className="notif-item-title">{n.title}</span>
                  {n.message && <span className="notif-item-msg">{n.message}</span>}
                  {!n.is_read && <span className="notif-unread-dot" aria-hidden="true" />}
                </button>
                <div className="notif-item-actions">
                  {!n.is_read && (
                    <button type="button" className="icon-btn" title="Mark as read" onClick={() => alerts.markRead(n.id)}>
                      <IconCheck size={14} />
                    </button>
                  )}
                  <button type="button" className="icon-btn danger" title="Delete notification" onClick={() => alerts.remove(n.id)}>
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
