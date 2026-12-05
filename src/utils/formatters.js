// Display formatting helpers.

// Up to two initials from the user's name (falls back to email), e.g. "EC".
export function getUserInitials(user) {
  return (user.name || user.email || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

// Compact "time ago" label for notification feeds (e.g. "just now", "5m", "3h").
export function formatRelativeTime(value) {
  if (!value) return "";
  const then = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.floor((Date.now() - then) / 1000);
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  try {
    return new Date(then).toLocaleDateString();
  } catch {
    return "";
  }
}
