// Shared helpers for the admin alert UI (bell dropdown + inbox page).

export const PRIORITY_FILTERS = ["All", "Unread", "Critical", "High", "Medium", "Low"];

export function priorityClass(priority) {
  switch (priority) {
    case "Critical": return "critical";
    case "High": return "high";
    case "Medium": return "medium";
    default: return "low";
  }
}

// Human-readable category shown on each notification.
const EVENT_LABELS = {
  failed_login: "Failed login",
  support_ticket: "Support ticket",
  device_enrolled: "Device enrollment",
  unenroll_request: "Unenrollment request",
  geofence_exit: "Geofence violation",
  security_event: "Security event",
};

export function eventLabel(eventType) {
  return EVENT_LABELS[eventType] || "Notification";
}
