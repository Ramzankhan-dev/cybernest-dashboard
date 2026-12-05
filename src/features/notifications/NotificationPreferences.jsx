// Notification settings: browser desktop notifications. Reads/writes the user's preferences via AdminAlertsContext,
// so it can be dropped into Profile.

import { useAdminAlerts } from "./AdminAlertsContext";
import { IconMonitor } from "../../components/icons";

function PrefToggle({ label, hint, checked, onChange, disabled }) {
  return (
    <label className={`pref-toggle ${disabled ? "is-disabled" : ""}`}>
      <span className="pref-toggle-text">
        <span className="pref-toggle-label">{label}</span>
        {hint && <span className="pref-toggle-hint">{hint}</span>}
      </span>
      <input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function NotificationPreferences() {
  const {
    prefs,
    updatePreference,
    desktopSupported,
    desktopPermission,
    requestDesktopPermission,
  } = useAdminAlerts();

  return (
    <div className="notif-prefs">
      <h3 style={{ fontSize: "0.95rem", margin: "0 0 0.3rem" }}>Notification alerts</h3>
      <p className="pref-intro">
        Choose how CyberNest alerts you when important events happen in your organization.
        Preferences are saved on this browser.
      </p>

      <div className="pref-group-title">Desktop</div>
      <div className="pref-desktop-row">
        <div className="pref-toggle-text">
          <span className="pref-toggle-label"><IconMonitor size={14} /> Browser desktop notifications</span>
          <span className="pref-toggle-hint">
            {!desktopSupported && "Not supported in this browser."}
            {desktopSupported && desktopPermission === "denied" && "Blocked — allow notifications in your browser settings."}
            {desktopSupported && desktopPermission === "granted" && "Show a system notification for new alerts."}
            {desktopSupported && desktopPermission === "default" && "Ask your browser for permission to show alerts."}
          </span>
        </div>
        {desktopSupported && desktopPermission === "granted" ? (
          <input
            type="checkbox"
            checked={prefs.desktopEnabled}
            onChange={(e) => updatePreference("desktopEnabled", e.target.checked)}
          />
        ) : desktopSupported && desktopPermission !== "denied" ? (
          <button type="button" className="ghost-dark" onClick={() => requestDesktopPermission()}>
            Enable
          </button>
        ) : (
          <span className="pref-na">Unavailable</span>
        )}
      </div>
      <p className="pref-intro" style={{ marginTop: "0.4rem" }}>
        If desktop notifications are blocked, the in-dashboard bell and inbox still work normally.
      </p>
    </div>
  );
}
