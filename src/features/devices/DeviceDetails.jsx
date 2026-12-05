// Device details panel: General / Location / Apps / Policy / Commands tabs.

import { useEffect, useState } from "react";
import { sendCommand } from "../commands/commandService";
import {
  assignPolicy,
  getCurrentPolicy,
  getPolicyHistory,
  unassignDevicePolicy,
} from "../policies/policyService";
import { AppsPanel } from "./DeviceApps";
import { HistoryPanel } from "./DeviceCommandHistory";
import { LocationPanel } from "./DeviceLocation";
import { enrollmentTypeLabel, isDeviceOnline } from "./deviceUtils";
import { getDeviceRestrictions } from "./deviceService";
import { formatDateTime } from "../../utils/dateFormat";
import { deviceDisplayName } from "../../utils/deviceName";

// Commands tab toggles: one button per restriction that shows the action
// for the current state (e.g. "Block camera" when allowed, "Unblock camera"
// when blocked). All of these are handled by the Android Agent.
const TOGGLES = [
  { key: "camera", on: "block_camera", off: "unblock_camera", onLabel: "Block camera", offLabel: "Unblock camera" },
  { key: "bluetooth", on: "block_bluetooth", off: "unblock_bluetooth", onLabel: "Block Bluetooth", offLabel: "Unblock Bluetooth" },
  { key: "locked", on: "lock", off: "unlock", onLabel: "Lock", offLabel: "Unlock" },
  { key: "kiosk", on: "enable_kiosk", off: "disable_kiosk", onLabel: "Enable Kiosk", offLabel: "Disable Kiosk" },
];

// Restrictions a policy enforces, for the "Currently assigned policy" summary.
const POLICY_FLAG_LABELS = [
  ["camera_blocked", "Camera"], ["bluetooth_blocked", "Bluetooth"], ["wifi_restricted", "Wi-Fi"],
  ["mobile_data_blocked", "Mobile data always on"], ["usb_transfer_blocked", "USB"], ["screenshot_blocked", "Screenshot"],
  ["usb_debugging_blocked", "USB debugging"], ["mobile_hotspot_blocked", "Hotspot"], ["airplane_mode_blocked", "Airplane mode"],
  ["location_services_blocked", "Location"], ["factory_reset_blocked", "Factory reset"],
  ["prevent_unknown_sources", "Unknown sources"], ["prevent_play_store", "Play Store"], ["kiosk_mode", "Kiosk"],
];
function policySummary(p) {
  const flags = POLICY_FLAG_LABELS.filter(([key]) => p[key]).map(([, label]) => label);
  if (p.blocked_apps) flags.push("Blocked apps");
  if (p.password_required) flags.push("Password");
  return flags.length ? flags.join(" · ") : "No restrictions";
}

// Assignment history entry state (from GET /api/devices/:uid/policy-history).
const HISTORY_STATE_BADGES = {
  active: { label: "Active", className: "active" },
  disabled: { label: "Assigned · policy disabled", className: "setup" },
  replaced: { label: "Re-applied later", className: "setup" },
  unassigned: { label: "Unassigned", className: "suspended" },
};

export function DeviceDetailsView({ device, token, policies, onCommandSent, onClose, readOnly }) {
  const [tab, setTab] = useState("general");
  const [sending, setSending] = useState(null);
  // On/off state of each toggle on the Commands tab (camera, bluetooth,
  // kiosk, locked) — loaded from the backend and
  // flipped right away when a command is sent.
  const [restrictions, setRestrictions] = useState({ locked: !!device.is_locked });
  const [selectedPolicy, setSelectedPolicy] = useState("");
  const [currentPolicies, setCurrentPolicies] = useState([]); // active policies on the device, newest first
  const [loadingCurrentPolicy, setLoadingCurrentPolicy] = useState(false);
  const [policyHistory, setPolicyHistory] = useState([]);

  // Loads "Currently assigned policy" and "Assignment history" together (both
  // come from the same backend source, so they always match). Called on open,
  // after Apply / Unassign, and by the Refresh button.
  function loadCurrentPolicy() {
    setLoadingCurrentPolicy(true);
    return Promise.all([
      getCurrentPolicy(token, device.device_uid)
        .then((data) => setCurrentPolicies(data.policies || []))
        .catch(() => setCurrentPolicies([])),
      getPolicyHistory(token, device.device_uid)
        .then((data) => setPolicyHistory(data.history || []))
        .catch(() => setPolicyHistory([])),
    ]).finally(() => setLoadingCurrentPolicy(false));
  }

  useEffect(() => { loadCurrentPolicy(); }, [device.device_uid]);

  function loadRestrictions() {
    getDeviceRestrictions(token, device.device_uid)
      .then((state) => setRestrictions((prev) => ({ ...prev, ...state })))
      .catch(() => {});
  }

  useEffect(() => { if (tab === "commands") loadRestrictions(); }, [tab, device.device_uid]);

  async function handleCommand(commandType, packageName = null) {
    setSending(commandType);
    try {
      await sendCommand(token, device.device_uid, commandType, packageName);
      onCommandSent(`${commandType} sent to ${deviceDisplayName(device)}`);
      const toggle = TOGGLES.find((t) => t.on === commandType || t.off === commandType);
      if (toggle) setRestrictions((prev) => ({ ...prev, [toggle.key]: toggle.on === commandType }));
      // Kiosk: re-read the state once the phone has answered (a failed command flips it back).
      if (toggle && toggle.key === "kiosk") setTimeout(loadRestrictions, 6000);
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setSending(null);
    }
  }

  async function handleWipe() {
    const confirmed = window.confirm(
      `⚠️ This will PERMANENTLY ERASE all data on "${deviceDisplayName(device)}". This cannot be undone. Continue?`
    );
    if (!confirmed) return;
    setSending("wipe");
    try {
      await sendCommand(token, device.device_uid, "wipe");
      onCommandSent(`Wipe command sent to ${deviceDisplayName(device)}`);
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setSending(null);
    }
  }

  async function handleApplyPolicy() {
    if (!selectedPolicy) return;
    setSending("apply_policy");
    try {
      const data = await assignPolicy(token, selectedPolicy, device.device_uid);
      onCommandSent(`Policy applied (${data.commands_sent.length} rules)`);
      loadCurrentPolicy();
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setSending(null);
    }
  }

  async function handleUnassignPolicy() {
    const selected = policies.find((p) => String(p.id) === String(selectedPolicy));
    const question = selected
      ? `Remove only "${selected.name}" from this device and reverse what it enforces? Other assigned policies stay.`
      : `Remove ALL policies from this device and reverse their restrictions (camera, Wi-Fi, kiosk, etc.)?`;
    if (!window.confirm(question)) return;
    setSending("unassign_policy");
    try {
      const data = await unassignDevicePolicy(token, device.device_uid, selected ? selected.id : null);
      onCommandSent(data.message);
      loadCurrentPolicy();
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setSending(null);
    }
  }

  // The employee the device is assigned to (joined from the employees table); falls back to the label typed at enrollment.
  const userName = device.assigned_employee_name || device.employee_name;

  return (
    <section className="details-panel">
      <div className="history-header">
        <h2 style={{ border: "none", margin: 0 }}>
          {deviceDisplayName(device)} — {userName || "Unassigned"}
        </h2>
        <button className="ghost-dark" onClick={onClose}>Close</button>
      </div>

      <div className="tab-strip">
        {["general", "location", "apps", "policy", "commands"].map((t) => (
          <button
            key={t}
            className={`tab-btn ${tab === t ? "active" : ""}`}
            onClick={() => setTab(t)}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === "general" && (
        <div>
          <div className="table-scroll"><table style={{ marginBottom: "1.2rem" }}>
            <tbody>
              <tr><td><strong>Device Name</strong></td><td>{deviceDisplayName(device)}</td></tr>
              <tr><td><strong>Device UID</strong></td><td className="mono">{device.device_uid}</td></tr>
              <tr><td><strong>Assigned User</strong></td><td>{userName || "Unassigned"}</td></tr>
              {device.assigned_employee_email && <tr><td><strong>User email</strong></td><td>{device.assigned_employee_email}</td></tr>}
              {device.assigned_employee_phone && <tr><td><strong>User phone</strong></td><td>{device.assigned_employee_phone}</td></tr>}
              {device.assigned_employee_designation && <tr><td><strong>User designation</strong></td><td>{device.assigned_employee_designation}</td></tr>}
              <tr><td><strong>Department</strong></td><td>{device.department_name || "Unassigned"}</td></tr>
              <tr><td><strong>Enrollment</strong></td><td>{enrollmentTypeLabel(device)}{device.enrollment_profile_name ? ` — ${device.enrollment_profile_name}` : ""}</td></tr>
              <tr><td><strong>Manufacturer</strong></td><td>{device.manufacturer || "—"}</td></tr>
              <tr><td><strong>Model</strong></td><td>{device.model || "—"}</td></tr>
              <tr><td><strong>Device ID</strong></td><td className="mono">{device.device_identifier || "—"}</td></tr>
              <tr><td><strong>IMEI</strong></td><td className="mono">{device.imei || "—"}</td></tr>
              <tr><td><strong>Android version</strong></td><td>{device.android_version || "—"}</td></tr>
              <tr><td><strong>RAM</strong></td><td>{device.ram_gb != null ? `${device.ram_gb} GB` : "—"}</td></tr>
              <tr><td><strong>Storage</strong></td><td>{device.storage_used_gb != null ? `${device.storage_used_gb} / ${device.storage_total_gb} GB` : "—"}</td></tr>
              <tr><td><strong>Network</strong></td><td>{device.network_info || "—"}</td></tr>
              <tr><td><strong>Battery</strong></td><td>{device.battery_level != null ? `${device.battery_level}%` : "—"}</td></tr>
              <tr><td><strong>Status</strong></td><td>{isDeviceOnline(device) ? "online" : "offline"}</td></tr>
              <tr><td><strong>Last seen</strong></td><td>{device.last_seen ? formatDateTime(device.last_seen) : "—"}</td></tr>
              <tr><td><strong>Enrolled</strong></td><td>{device.enrolled_at ? formatDateTime(device.enrolled_at) : "—"}</td></tr>
            </tbody>
          </table></div>
          <div className="quick-actions">
            {!readOnly ? (
              <>
                <button onClick={() => handleCommand(restrictions.locked ? "unlock" : "lock")} disabled={sending !== null}>{restrictions.locked ? "Unlock" : "Lock"}</button>
                <button onClick={() => handleCommand("ring")} disabled={sending !== null}>Ring</button>
                <button onClick={() => handleCommand("sync")} disabled={sending !== null}>Sync</button>
                <button className="danger" onClick={handleWipe} disabled={sending !== null}>Wipe</button>
              </>
            ) : (
              <p className="empty-state" style={{ margin: 0 }}>Read-only — Super Admin cannot send commands to devices.</p>
            )}
          </div>
        </div>
      )}

      {tab === "location" && (
        <LocationPanel device={device} token={token} onCommandSent={onCommandSent} readOnly={readOnly} />
      )}

      {tab === "apps" && (
        <AppsPanel deviceUid={device.device_uid} token={token} onCommandSent={onCommandSent} embedded readOnly={readOnly} />
      )}

      {tab === "policy" && (
        <div>
          <div className="dash-header-row" style={{ marginBottom: "0.8rem" }}>
            <div className="app-block-label" style={{ margin: 0 }}>Currently assigned policy:</div>
            <button className="ghost-dark" onClick={loadCurrentPolicy} disabled={loadingCurrentPolicy}>
              {loadingCurrentPolicy ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          <div className="policy-panel" style={{ marginBottom: "1.2rem" }}>
            {loadingCurrentPolicy && <p style={{ margin: 0 }}>Loading...</p>}
            {!loadingCurrentPolicy && currentPolicies.length === 0 && <p className="empty-state" style={{ margin: 0 }}>No policy currently assigned to this device.</p>}
            {!loadingCurrentPolicy && currentPolicies.map((p) => (
              <div key={p.id} style={{ marginBottom: "0.3rem" }}>
                <strong>{p.name}</strong>
                <span className="badge active" style={{ marginLeft: "0.5rem" }}>Active</span>
                <span className="policy-flags" style={{ marginLeft: "0.5rem" }}>{policySummary(p)}</span>
              </div>
            ))}
          </div>

          <div className="app-block-label" style={{ marginBottom: "0.6rem" }}>Assignment history (every policy assigned to or unassigned from this device):</div>
          {!loadingCurrentPolicy && policyHistory.length === 0 && (
            <p className="empty-state" style={{ margin: "0 0 1.2rem" }}>No policy has been assigned to this device yet.</p>
          )}
          {policyHistory.length > 0 && (
            <ul className="policy-list" style={{ marginBottom: "1.2rem" }}>
              {policyHistory.map((h) => {
                const badge = HISTORY_STATE_BADGES[h.state] || HISTORY_STATE_BADGES.unassigned;
                return (
                  <li key={h.event_id} style={h.state === "active" ? undefined : { opacity: 0.75 }}>
                    <span>
                      <strong>{h.name || h.policy_name || `Policy #${h.policy_id}`}</strong>
                      <span style={{ marginLeft: "0.5rem", fontSize: "0.75rem" }}>{h.action === "unassigned" ? "Unassigned" : "Assigned"}</span>
                      <span className={`badge ${badge.className}`} style={{ marginLeft: "0.5rem" }}>{badge.label}</span>
                      {h.action === "assigned" && <span className="policy-flags" style={{ marginLeft: "0.5rem" }}>{policySummary(h)}</span>}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      {formatDateTime(h.created_at)}{h.performed_by_name ? ` · by ${h.performed_by_name}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {!readOnly && (
            <>
              <div className="app-block-label" style={{ marginBottom: "0.6rem" }}>Apply a saved policy:</div>
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.2rem" }}>
                <select value={selectedPolicy} onChange={(e) => setSelectedPolicy(e.target.value)}>
                  <option value="">Select a saved policy…</option>
                  {policies.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <button disabled={sending !== null || !selectedPolicy} onClick={handleApplyPolicy}>
                  {sending === "apply_policy" ? "Applying..." : "Apply policy"}
                </button>
                <button disabled={sending !== null} onClick={handleUnassignPolicy}>
                  {sending === "unassign_policy" ? "Removing..." : selectedPolicy ? "Unassign selected policy" : "Unassign all policies"}
                </button>
              </div>
            </>
          )}
          {policies.length > 0 && (
            <>
              <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "0 0 0.4rem" }}>
                All policies in your organization (not necessarily applied to this device — use "Apply policy" above to assign one):
              </p>
              <ul className="policy-list">
                {policies.map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    <span className="policy-flags">
                      {p.camera_blocked && "Camera "}
                      {p.bluetooth_blocked && "Bluetooth "}
                      {p.wifi_restricted && "Wi-Fi "}
                      {p.mobile_data_blocked && "Mobile data always on "}
                      {p.usb_transfer_blocked && "USB "}
                      {p.kiosk_mode && "Kiosk "}
                      {p.working_hours_start && p.working_hours_end && `${p.working_hours_start.slice(0,5)}–${p.working_hours_end.slice(0,5)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {tab === "commands" && (
        <div>
          {!readOnly ? (
            <>
              <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", margin: "0 0 0.8rem" }}>
                These commands are carried out by the CyberNest Agent app on the phone. The phone must be online and the Agent must be Device Owner.
              </p>
              <div className="quick-actions" style={{ marginBottom: "1.2rem" }}>
                {TOGGLES.map((t) => {
                  const active = !!restrictions[t.key];
                  const commandType = active ? t.off : t.on;
                  return (
                    <button key={t.key} onClick={() => handleCommand(commandType)} disabled={sending !== null}>
                      {sending === commandType ? "Sending..." : active ? t.offLabel : t.onLabel}
                    </button>
                  );
                })}
                <button onClick={() => handleCommand("ring")} disabled={sending !== null}>{sending === "ring" ? "Sending..." : "Ring"}</button>
                <button onClick={() => handleCommand("sync")} disabled={sending !== null}>{sending === "sync" ? "Sending..." : "Sync"}</button>
                <button onClick={() => handleCommand("refresh_policy")} disabled={sending !== null}>{sending === "refresh_policy" ? "Sending..." : "Refresh Policy"}</button>
                <button onClick={() => handleCommand("restart")} disabled={sending !== null}>{sending === "restart" ? "Sending..." : "Restart"}</button>
                <button className="danger" onClick={handleWipe} disabled={sending !== null}>{sending === "wipe" ? "Sending..." : "Wipe"}</button>
              </div>
            </>
          ) : (
            <p className="empty-state">Read-only — Super Admin cannot send commands to devices.</p>
          )}
          <h2 style={{ fontSize: "0.95rem" }}>Command history</h2>
          <HistoryPanel deviceUid={device.device_uid} token={token} embedded />
        </div>
      )}
    </section>
  );
}
