// Device display name — the name assigned through Pre-Approved Devices
// (device_name) is the primary human-readable device identifier everywhere.
// Legacy devices enrolled without a pre-approved record fall back to the
// hardware model, then to the device_uid.
export function deviceDisplayName(device) {
  if (!device) return "Unknown device";
  const clean = (v) => (v === undefined || v === null ? "" : String(v).trim());
  return clean(device.device_name) || clean(device.model) || clean(device.device_uid) || "Unknown device";
}

// Case-insensitive search across the device name and the other identifiers.
export function deviceMatches(device, query, extra = []) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return [device && device.device_name, device && device.model, device && device.device_uid, ...extra]
    .some((v) => v && String(v).toLowerCase().includes(q));
}
