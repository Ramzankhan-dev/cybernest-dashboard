// Per-user admin-notification preferences (sound + desktop), persisted in
// localStorage — the same per-user convention the app already uses for
// theme (context/ThemeContext.jsx) and seen device requests
// (utils/requestsSeen.js). No backend change is needed for these UI prefs.
//
// Defaults follow the feature spec §9:
//   Critical sound ON, High sound ON, Medium sound OFF, Low sound OFF,
//   desktop notifications requested from the user on demand.

export const ALERT_PREF_DEFAULTS = {
  soundEnabled: true,
  criticalSound: true,
  highSound: true,
  mediumSound: false,
  lowSound: false,
  desktopEnabled: false,
};

function key(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return `cybernest_alert_prefs_${payload.id}`;
  } catch {
    return "cybernest_alert_prefs";
  }
}

export function readAlertPrefs(token) {
  try {
    const raw = window.localStorage.getItem(key(token));
    if (!raw) return { ...ALERT_PREF_DEFAULTS };
    return { ...ALERT_PREF_DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...ALERT_PREF_DEFAULTS };
  }
}

export function writeAlertPrefs(token, prefs) {
  try {
    window.localStorage.setItem(key(token), JSON.stringify(prefs));
  } catch {
    // Storage unavailable — preferences still apply for this session.
  }
}

// Master switch + per-priority switch combined.
export function soundAllowedForPriority(prefs, priority) {
  if (!prefs?.soundEnabled) return false;
  if (priority === "Critical") return !!prefs.criticalSound;
  if (priority === "High") return !!prefs.highSound;
  if (priority === "Medium") return !!prefs.mediumSound;
  return !!prefs.lowSound; // Low / informational
}
