// Live Chat page — a two-panel layout (conversation list + open chat).
//
// Role-specific layout:
//   Super Admin     -> list of every Organization Admin (private conversations)
//   Organization Admin -> tabs: Department Coordination | Super Admin
//   Department Manager -> Department Coordination only
//
// Visibility here is cosmetic; every fetch and room join is authorized on
// the backend.

import { useEffect, useMemo, useState } from "react";
import { useChat } from "./ChatContext";
import { useAiSupport } from "../aiSupport/AiSupportContext";
import ConversationList from "./ConversationList";
import ChatWindow from "./ChatWindow";
import { IconBell, IconBellOff, IconMessage, IconPlus } from "../../components/icons";
import { DIRECT_TYPE, GROUP_TYPE, SUPER_TYPE } from "./chatUi";

export default function ChatPage({ user }) {
  const chat = useChat();
  const aiSupport = useAiSupport();
  const [mobilePane, setMobilePane] = useState("list");
  const [tab, setTab] = useState(GROUP_TYPE);
  // Organization Admin: "message a specific Department Manager" picker.
  const [pickerOpen, setPickerOpen] = useState(false);
  const [managers, setManagers] = useState([]);
  const [managersLoading, setManagersLoading] = useState(false);
  const [managersError, setManagersError] = useState("");

  const isSuper = !!(user && user.is_super_admin);
  const isOrgAdmin = !isSuper && !!user && user.role === "OrganizationAdmin";

  const enabled = !!(chat && chat.enabled);
  const conversations = useMemo(() => (chat ? chat.conversations : []), [chat]);
  const activeConversationId = chat ? chat.activeConversationId : null;
  const activeConversation = chat ? chat.activeConversation : null;
  const selectConversation = chat ? chat.selectConversation : null;
  const leaveConversation = chat ? chat.leaveConversation : null;

  const groupConversation = useMemo(
    () => conversations.find((c) => c.conversation_type === GROUP_TYPE) || null,
    [conversations]
  );
  // Direct (one-to-one) chats between the Organization Admin and a manager.
  const directConversations = useMemo(
    () => conversations.filter((c) => c.conversation_type === DIRECT_TYPE),
    [conversations]
  );
  const directIdsKey = directConversations.map((c) => c.id).join(",");
  const superConversation = useMemo(
    () => conversations.find((c) => c.conversation_type === SUPER_TYPE) || null,
    [conversations]
  );

  // Organization Admin / Department Manager: keep the open chat in sync with
  // the selected tab. The Department tab holds the group chat AND any direct
  // chats; the Super Admin tab holds only the Super Admin chat. If the open
  // chat does not belong to the current tab, fall back to that tab's default.
  useEffect(() => {
    if (!enabled || isSuper || !selectConversation) return;
    const onSuperTab = isOrgAdmin && tab === SUPER_TYPE;
    const allowedIds = onSuperTab
      ? (superConversation ? [superConversation.id] : [])
      : [groupConversation, ...directConversations].filter(Boolean).map((c) => c.id);
    if (allowedIds.includes(activeConversationId)) return;
    const target = onSuperTab ? superConversation : groupConversation;
    if (target) selectConversation(target.id);
  }, [enabled, isSuper, isOrgAdmin, tab, groupConversation && groupConversation.id,
      superConversation && superConversation.id, directIdsKey, activeConversationId, selectConversation]);

  // Super Admin: open the first Organization Admin conversation once loaded.
  useEffect(() => {
    if (!enabled || !isSuper || !selectConversation) return;
    if (activeConversationId || conversations.length === 0) return;
    selectConversation(conversations[0].id);
  }, [enabled, isSuper, conversations, activeConversationId, selectConversation]);

  // Leave the room when navigating away from the chat page.
  useEffect(() => {
    if (!leaveConversation) return undefined;
    return () => leaveConversation();
  }, [leaveConversation]);

  if (!enabled) {
    return (
      <div className="chat-page">
        <div className="empty-state">Live Chat isn’t available for this account.</div>
      </div>
    );
  }

  async function togglePicker() {
    const next = !pickerOpen;
    setPickerOpen(next);
    if (!next) return;
    setManagersLoading(true);
    setManagersError("");
    try {
      setManagers(await chat.loadDirectManagers());
    } catch (err) {
      setManagersError(err.message);
    } finally {
      setManagersLoading(false);
    }
  }

  async function startDirect(managerId) {
    try {
      await chat.openDirectConversation(managerId);
      setPickerOpen(false);
      setMobilePane("chat");
    } catch (err) {
      setManagersError(err.message);
    }
  }

  const showTabs = isOrgAdmin;
  // Unread messages waiting in each tab's conversation (cleared once opened).
  // The Department tab's badge covers the group chat plus every direct chat.
  const groupUnread = [groupConversation, ...directConversations]
    .filter(Boolean)
    .reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const superUnread = superConversation ? (superConversation.unread_count || 0) : 0;
  const listConversations = isSuper
    ? conversations
    : (isOrgAdmin && tab === SUPER_TYPE)
      ? (superConversation ? [superConversation] : [])
      : [groupConversation, ...directConversations].filter(Boolean);

  return (
    <div className={`chat-page ${mobilePane === "chat" && activeConversation ? "chat-mobile-open" : ""}`.trim()}>
      <div className="chat-shell">
        <aside className="chat-list-pane">
          <div className="chat-list-head">
            <div className="chat-list-title">
              <IconMessage size={18} />
              <span>Live Chat</span>
              <span
                className={`chat-conn ${chat.connected ? "on" : "off"}`}
                title={chat.connected ? "Connected" : "Reconnecting…"}
              />
            </div>
            <button
              type="button"
              className="chat-sound-toggle ghost"
              onClick={() => chat.setSoundEnabled(!chat.soundEnabled)}
              title={chat.soundEnabled ? "Mute message sound" : "Unmute message sound"}
              aria-label={chat.soundEnabled ? "Mute message sound" : "Unmute message sound"}
            >
              {chat.soundEnabled ? <IconBell size={16} /> : <IconBellOff size={16} />}
            </button>
          </div>

          {showTabs && (
            <div className="tab-strip chat-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === GROUP_TYPE}
                className={`tab-btn ${tab === GROUP_TYPE ? "active" : ""}`.trim()}
                onClick={() => setTab(GROUP_TYPE)}
              >
                Department Coordination
                {groupUnread > 0 && <span className="chat-tab-badge" aria-label={`${groupUnread} unread`}>{groupUnread > 99 ? "99+" : groupUnread}</span>}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === SUPER_TYPE}
                className={`tab-btn ${tab === SUPER_TYPE ? "active" : ""}`.trim()}
                onClick={() => setTab(SUPER_TYPE)}
              >
                Super Admin
                {superUnread > 0 && <span className="chat-tab-badge" aria-label={`${superUnread} unread`}>{superUnread > 99 ? "99+" : superUnread}</span>}
              </button>
            </div>
          )}

          {isOrgAdmin && tab === GROUP_TYPE && (
            <div className="chat-direct">
              <button type="button" className="chat-direct-btn ghost" onClick={togglePicker} aria-expanded={pickerOpen}>
                <IconPlus size={14} />
                <span>Message a manager</span>
              </button>
              {pickerOpen && (
                <div className="chat-direct-panel">
                  {managersLoading && <p className="chat-direct-empty">Loading…</p>}
                  {!managersLoading && managersError && <p className="chat-direct-empty">{managersError}</p>}
                  {!managersLoading && !managersError && managers.length === 0 && (
                    <p className="chat-direct-empty">No Department Managers in your organization yet.</p>
                  )}
                  {!managersLoading && managers.map((m) => (
                    <button key={m.id} type="button" className="chat-direct-item" onClick={() => startDirect(m.id)}>
                      <span className="chat-direct-name">{m.name}</span>
                      <span className="chat-direct-dept">{m.department_name || "Department Manager"}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <ConversationList
            conversations={listConversations}
            activeId={activeConversationId}
            viewer={user}
            onlineUserIds={chat.onlineUserIds}
            superAdminOnline={chat.superAdminOnline}
            onSelect={(id) => { selectConversation(id); setMobilePane("chat"); }}
            onOpenAi={aiSupport?.enabled ? () => aiSupport.openPanel() : null}
          />
        </aside>

        <section className="chat-window-pane">
          {activeConversation ? (
            <ChatWindow
              conversation={activeConversation}
              viewer={user}
              onBack={() => setMobilePane("list")}
            />
          ) : (
            <div className="chat-placeholder">
              <IconMessage size={40} />
              <p>
                {isSuper
                  ? "Select an Organization Admin to open your private conversation."
                  : "Select a conversation to start chatting."}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
