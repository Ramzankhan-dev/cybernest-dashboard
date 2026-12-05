// Small helpers for the Device Map page.

// A location older than this is flagged "stale" (the device may have moved since).
export const STALE_LOCATION_SECONDS = 24 * 60 * 60;

export function formatAge(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function isLocationStale(device, extraSeconds = 0) {
  if (!device.has_location || device.location_age_seconds === null || device.location_age_seconds === undefined) return false;
  return device.location_age_seconds + extraSeconds > STALE_LOCATION_SECONDS;
}

export function formatCoords(lat, lng) {
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}
