// Left panel of the Live Chat page: search + the conversations the viewer
// is allowed to see. The list itself is already authorized server-side;
// this only renders it.

import { useMemo, useState } from "react";
import { BrandMark, IconSearch } from "../../components/icons";
import {
  avatarContent, conversationDisplay, conversationPeerOnline, formatListTime,
} from "./chatUi";

export default function ConversationList({ conversations, activeId, viewer, onlineUserIds, superAdminOnline, onSelect, onOpenAi }) {
  const [query, setQuery] = useState("");

  const items = useMemo(() => {
    const term = query.trim().toLowerCase();
    const mapped = (conversations || []).map((c) => ({
      conversation: c,
      display: conversationDisplay(c, viewer),
    })).sort((a, b) => {
      const timestamp = (item) => {
        const value = item.conversation.last_message_at
          || item.conversation.updated_at
          || item.conversation.created_at;
        const parsed = value ? new Date(value).getTime() : 0;
        return Number.isFinite(parsed) ? parsed : 0;
      };
      return timestamp(b) - timestamp(a);
    });
    if (!term) return mapped;
    return mapped.filter(({ conversation, display }) => (
      display.title.toLowerCase().includes(term)
      || display.subtitle.toLowerCase().includes(term)
      || (conversation.last_message_preview || "").toLowerCase().includes(term)
    ));
  }, [conversations, query, viewer]);

  return (
    <div className="chat-list">
      <div className="chat-search">
        <IconSearch size={16} className="chat-search-icon" />
        <input
          type="search"
          className="chat-search-input"
          placeholder="Search conversations or people"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search conversations"
        />
      </div>

      <div className="chat-list-scroll">
        {onOpenAi && (
          <button type="button" className="chat-conv ai-chat-entry" onClick={onOpenAi}>
            <span className="chat-avatar ai" aria-hidden="true">
              <BrandMark size={30} className="chat-ai-brand" />
            </span>
            <span className="chat-conv-body">
              <span className="chat-conv-top">
                <span className="chat-conv-name">CyberNest AI Assistant</span>
                <span className="chat-ai-badge">AI</span>
              </span>
              <span className="chat-conv-preview">Ask for help with CyberNest</span>
              <span className="chat-conv-sub">Verified support assistant</span>
            </span>
          </button>
        )}
        {items.length === 0 && (
          <p className="chat-list-empty">
            {query ? "No conversations match your search." : "No conversations yet."}
          </p>
        )}

        {items.map(({ conversation, display }) => {
          const online = conversationPeerOnline(conversation, viewer, onlineUserIds, superAdminOnline);
          const unread = conversation.unread_count || 0;
          // Only the message text — the sender's name is intentionally not shown.
          const preview = conversation.last_message_preview || "No messages yet";
          return (
            <button
              key={conversation.id}
              type="button"
              className={`chat-conv ${activeId === conversation.id ? "active" : ""}`.trim()}
              onClick={() => onSelect(conversation.id)}
            >
              <span className={`chat-avatar ${display.avatarKind}`} aria-hidden="true">
                {avatarContent(display)}
                {online && <span className="chat-avatar-dot" />}
              </span>
              <span className="chat-conv-body">
                <span className="chat-conv-top">
                  <span className="chat-conv-name">{display.title}</span>
                  <span className="chat-conv-time">{formatListTime(conversation.last_message_at)}</span>
                </span>
                <span className="chat-conv-bottom">
                  <span className="chat-conv-preview">{preview}</span>
                  {unread > 0 && <span className="chat-unread-badge">{unread > 99 ? "99+" : unread}</span>}
                </span>
                {/* Subtitle (organization / role context) */}
                <span className="chat-conv-sub">{display.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
