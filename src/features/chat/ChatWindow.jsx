// Right panel of the Live Chat page: header (peer + presence), message
// history with day separators, read receipts, typing indicator and the
// composer. All data comes from ChatContext — nothing is fetched here.

import { useEffect, useMemo, useRef } from "react";
import { useChat } from "./ChatContext";
import MessageComposer from "./MessageComposer";
import ChatAttachment from "./ChatAttachment";
import { IconChevronLeft, IconCheck } from "../../components/icons";
import { formatClock, formatDate, dayKeyOf, dayRelative, formatLastSeen } from "../../utils/dateFormat";
import {
  avatarContent, conversationDisplay, isMessageSeen, linkify, roleLabel, typingLabel,
} from "./chatUi";

function dayLabel(value) {
  const rel = dayRelative(value);
  if (rel === "today") return "Today";
  if (rel === "yesterday") return "Yesterday";
  return formatDate(value);
}

// A caption-less file message stores "📎 name" as its body for list previews;
// the file card already shows the name, so only real captions render as text.
function showBody(m) {
  if (!m.body) return false;
  if (!m.attachment) return true;
  return m.body !== `\u{1F4CE} ${m.attachment.file_name}`;
}

function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function ReadTick({ seen }) {
  return (
    <span className={`chat-tick ${seen ? "seen" : ""}`.trim()} title={seen ? "Seen" : "Sent"} aria-label={seen ? "Seen" : "Sent"}>
      <IconCheck size={13} />
      {seen && <IconCheck size={13} className="chat-tick-second" />}
    </span>
  );
}

export default function ChatWindow({ conversation, viewer, onBack }) {
  const chat = useChat();
  const scrollRef = useRef(null);
  const atBottomRef = useRef(true);

  const {
    messages, messagesLoading, avatars, hasMore, typingUsers, peerOnlineIds, peerLastSeen, peerReadAt,
    loadOlderMessages, sendMessage, sendAttachment, setTyping, retryMessage,
  } = chat;

  const display = conversationDisplay(conversation, viewer);
  const typing = typingLabel(typingUsers);

  // Build the render list: a date separator whenever the day changes.
  const renderItems = useMemo(() => {
    const items = [];
    let lastDay = null;
    (messages || []).forEach((m) => {
      const key = dayKeyOf(m.created_at);
      if (key && key !== lastDay) {
        items.push({ type: "day", id: `day-${key}`, label: dayLabel(m.created_at) });
        lastDay = key;
      }
      items.push({ type: "msg", id: m.id, message: m });
    });
    return items;
  }, [messages]);

  // Reset to the bottom when switching conversations.
  useEffect(() => {
    atBottomRef.current = true;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversation.id]);

  // Auto-scroll only when the reader is already near the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !atBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [renderItems.length, typing]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  // Presence line: green dot + "Online", or "last seen ..." when offline.
  let statusText;
  let statusClass;
  let showDot = false;
  if (display.isGroup) {
    const n = peerOnlineIds.size;
    statusText = n > 0 ? `${n} online` : "No one else online";
    statusClass = n > 0 ? "on" : "off";
    showDot = n > 0;
  } else if (peerOnlineIds.size > 0) {
    statusText = "Online";
    statusClass = "on";
    showDot = true;
  } else {
    const stamps = Object.values(peerLastSeen || {}).filter(Boolean).sort();
    statusText = formatLastSeen(stamps.length ? stamps[stamps.length - 1] : null);
    statusClass = "off";
  }

  return (
    <div className="chat-window">
      <header className="chat-window-head">
        <button type="button" className="chat-back ghost" onClick={onBack} aria-label="Back to conversations">
          <IconChevronLeft size={18} />
        </button>
        <span className={`chat-avatar ${display.avatarKind}`} aria-hidden="true">{avatarContent(display)}</span>
        <div className="chat-window-title">
          <span className="chat-window-name">{display.title}</span>
          <span className="chat-window-subline">
            {display.designation && <span className="chat-window-role">{display.designation}</span>}
            <span className={`chat-window-status ${statusClass}`}>
              {showDot && <span className="chat-status-dot" />}
              {statusText}
            </span>
          </span>
        </div>
        {!display.isGroup && display.subtitle && (
          <span className="chat-window-org">{display.subtitle}</span>
        )}
      </header>

      <div className="chat-messages" ref={scrollRef} onScroll={handleScroll}>
        {hasMore && (
          <div className="chat-load-older">
            <button type="button" className="ghost" disabled={messagesLoading} onClick={loadOlderMessages}>
              {messagesLoading ? "Loading…" : "Load older messages"}
            </button>
          </div>
        )}

        {messagesLoading && messages.length === 0 && <p className="chat-list-empty">Loading messages…</p>}
        {!messagesLoading && messages.length === 0 && (
          <p className="chat-list-empty">No messages yet. Say hello.</p>
        )}

        {renderItems.map((item) => {
          if (item.type === "day") {
            return <div key={item.id} className="chat-day-sep"><span>{item.label}</span></div>;
          }
          const m = item.message;
          const isOwn = m.sender_id === viewer.id;
          const seen = isOwn && isMessageSeen(m, peerReadAt);
          return (
            <div key={item.id} className={`chat-msg-row ${isOwn ? "own" : "other"}`}>
              {!isOwn && display.isGroup && (
                <span className="chat-msg-sender">
                  <span className="chat-msg-avatar" aria-hidden="true">
                    {avatars && avatars[m.sender_id]
                      ? <img src={avatars[m.sender_id]} alt="" draggable={false} />
                      : initialsOf(m.sender_name)}
                  </span>
                  {m.sender_name}
                  {roleLabel(m.sender_role) && <span className="chat-msg-role">{roleLabel(m.sender_role)}</span>}
                </span>
              )}
              <div className={`chat-bubble ${isOwn ? "own" : "other"}${m.attachment ? " has-attachment" : ""}`}>
                {m.attachment && <ChatAttachment attachment={m.attachment} />}
                {showBody(m) && <div className="chat-bubble-text">{linkify(m.body)}</div>}
              </div>
              <div className="chat-msg-meta">
                <span className="chat-msg-time">{formatClock(m.created_at)}</span>
                {isOwn && m.failed && (
                  <button type="button" className="chat-retry" onClick={() => retryMessage(m.id)}>
                    {m.attachment ? "Upload failed" : "Not sent"}{m.error ? ` (${m.error})` : ""} · Tap to retry
                  </button>
                )}
                {isOwn && !m.failed && (m.pending ? <span className="chat-pending" title="Sending…">⏱</span> : <ReadTick seen={seen} />)}
              </div>
            </div>
          );
        })}

        {typing && (
          <div className="chat-msg-row other">
            <div className="chat-bubble other chat-typing" aria-label="Someone is typing">
              <span /><span /><span />
            </div>
          </div>
        )}
      </div>

      <MessageComposer
        onSend={(text) => sendMessage(text)}
        onSendFile={(file, caption, previewUrl) => sendAttachment(file, caption, previewUrl)}
        onTyping={setTyping}
      />
    </div>
  );
}
