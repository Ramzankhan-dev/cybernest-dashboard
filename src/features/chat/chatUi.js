// Small presentation helpers shared by the Live Chat components.
// Purely cosmetic — no authorization logic lives here.

import { createElement } from "react";
import { formatClock, formatDate, dayRelative } from "../../utils/dateFormat";

export const GROUP_TYPE = "organization_group";
export const SUPER_TYPE = "superadmin_private";
export const DIRECT_TYPE = "department_direct";

// Role string (as sent by the backend) -> friendly label.
export function roleLabel(role) {
  if (role === "SuperAdmin") return "Super Admin";
  if (role === "OrganizationAdmin") return "Organization Admin";
  if (role === "DepartmentManager") return "Department Manager";
  return "";
}

// Up to two initials from any display name.
export function initialsFrom(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";
}

// Title / subtitle / avatar for a conversation, from the viewer's point of view.
// `title` is the headline name and `designation` is the role/context line
// shown directly under it in the chat header.
export function conversationDisplay(conversation, viewer) {
  if (!conversation) return null;

  if (conversation.conversation_type === GROUP_TYPE) {
    const orgName = conversation.organization_name || "";
    return {
      isGroup: true,
      title: "Department Coordination",
      designation: orgName || "Organization group",
      subtitle: orgName || "Your organization",
      avatarText: initialsFrom(orgName || "Group"),
      avatarKind: "group",
      avatarUrl: null,
    };
  }

  // department_direct — Organization Admin <-> one Department Manager. The
  // backend describes the OTHER person from the viewer's side (counterpart_*).
  if (conversation.conversation_type === DIRECT_TYPE) {
    const name = conversation.counterpart_name || "Direct message";
    const role = conversation.counterpart_role;
    return {
      isGroup: false,
      isDirect: true,
      title: name,
      designation: roleLabel(role) || "Direct message",
      subtitle: conversation.counterpart_department
        || (role === "OrganizationAdmin" ? "Direct message" : "Department Manager"),
      avatarText: initialsFrom(name),
      avatarKind: "user",
      avatarUrl: conversation.counterpart_avatar_url || null,
    };
  }

  // superadmin_private — Super Admin sees the Organization Admin; the
  // Organization Admin sees "Super Admin".
  if (viewer && viewer.is_super_admin) {
    const name = conversation.owner_name || "Organization Admin";
    return {
      isGroup: false,
      title: name,
      designation: "Organization Admin",
      subtitle: conversation.organization_name || "Platform",
      avatarText: initialsFrom(name),
      avatarKind: "user",
      avatarUrl: conversation.owner_avatar_url || null,
    };
  }

  return {
    isGroup: false,
    title: "Super Admin",
    designation: "CyberNest Platform",
    subtitle: "Platform",
    avatarText: "SA",
    avatarKind: "super",
    avatarUrl: conversation.super_admin_avatar_url || null,
  };
}

// Avatar content: the person's DP when they have one, otherwise initials.
export function avatarContent(display) {
  if (display && display.avatarUrl) {
    return createElement("img", { className: "chat-avatar-img", src: display.avatarUrl, alt: "", draggable: false });
  }
  return display ? display.avatarText : null;
}

// Whether a conversation's peer is known to be online (used for list dots).
export function conversationPeerOnline(conversation, viewer, onlineUserIds, superAdminOnline) {
  if (!conversation || !onlineUserIds) return false;
  if (conversation.conversation_type === DIRECT_TYPE) return onlineUserIds.has(conversation.counterpart_id);
  if (conversation.conversation_type !== SUPER_TYPE) return false;
  if (viewer && viewer.is_super_admin) return onlineUserIds.has(conversation.owner_user_id);
  return !!superAdminOnline;
}

// Short timestamp for the conversation list (organization time zone).
export function formatListTime(value) {
  if (!value) return "";
  const rel = dayRelative(value);
  if (rel === "today") return formatClock(value);
  if (rel === "yesterday") return "Yesterday";
  return formatDate(value);
}

// "Seen" tick comparison: an own message is read once a peer's last-read
// timestamp has passed it.
export function isMessageSeen(message, peerReadAt) {
  if (!peerReadAt || !message) return false;
  const seen = new Date(peerReadAt).getTime();
  const sent = new Date(message.created_at).getTime();
  return Number.isFinite(seen) && Number.isFinite(sent) && sent <= seen;
}

// Human summary of who is typing.
export function typingLabel(typingUsers) {
  const names = Object.values(typingUsers || {});
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}

// Wrap https/http URLs in the rendered message text into safe anchors.
// React escapes every plain-text segment, so message content can never
// inject markup (XSS-safe rendering).
export function linkify(text) {
  if (!text) return text;
  const parts = String(text).split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) => {
    if (/^https?:\/\//.test(part)) {
      return createElement(
        "a",
        {
          key: i,
          href: part,
          target: "_blank",
          rel: "noopener noreferrer",
          onClick: (e) => e.stopPropagation(),
        },
        part
      );
    }
    return part;
  });
}
