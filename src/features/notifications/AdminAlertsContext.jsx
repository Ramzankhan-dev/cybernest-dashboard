// Admin alert system context — the notification bell, badge, toasts
// and desktop notifications, shared by the header bell.
//
// Real-time delivery: the app has no Supabase Realtime wiring, so this
// uses an authenticated short-poll through the existing backend API
// (same pattern as the device-request poll in MainLayout). Polling,
// de-duplication and subscription cleanup all live here; components just
// read state.
//
// Rules enforced here (feature spec §5, §6):
//   * Toast fires ONLY for a genuinely new, unread notification — one
//     whose id was not in the list during the baseline fetch or any earlier
//     poll of this session. History loaded on page load / refresh never alerts.
//     (Tracked with a Set of seen ids, so it works for integer AND uuid ids.)
//   * Alerts are silent — no notification sounds.
//   * Respects the user's desktop preference.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getAlerts, markAlertRead, markAllAlertsRead, deleteAlert } from "./alertService";
import { readAlertPrefs, writeAlertPrefs } from "./alertPreferences";
import { priorityClass, eventLabel } from "./alertUi";
import { IconX } from "../../components/icons";
import {
  ensureAudio,
  isAudioReady,
  showDesktopNotification,
} from "../../utils/notificationSound";

const AdminAlertsContext = createContext(null);
const POLL_MS = 10000;
const PRIORITY_RANK = { Low: 0, Medium: 1, High: 2, Critical: 3 };
const MAX_TOASTS = 3;
const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchstart", "click"];

export function AdminAlertsProvider({ token, user, onNavigate, children }) {
  const canReceiveAlerts = !!user && (user.is_super_admin || user.role === "OrganizationAdmin");

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState(() => readAlertPrefs(token));
  const [criticalPulse, setCriticalPulse] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [desktopPermission, setDesktopPermission] = useState(() =>
    typeof window !== "undefined" && "Notification" in window ? window.Notification.permission : "unsupported"
  );

  const seenIdsRef = useRef(null);      // Set of ids seen this session (null = baseline not taken yet)
  const stoppedRef = useRef(false);
  const toastTimersRef = useRef(new Map());
  const onNavigateRef = useRef(onNavigate);
  const prefsRef = useRef(prefs);
  const notificationsRef = useRef(notifications);

  useEffect(() => { onNavigateRef.current = onNavigate; }, [onNavigate]);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);
  useEffect(() => { notificationsRef.current = notifications; }, [notifications]);

  const persistPrefs = useCallback((next) => {
    setPrefs(next);
    writeAlertPrefs(token, next);
  }, [token]);

  const updatePreference = useCallback((key, value) => {
    persistPrefs({ ...prefsRef.current, [key]: value });
  }, [persistPrefs]);

  // --- toasts -------------------------------------------------------------
  const dismissToast = useCallback((tid) => {
    const timer = toastTimersRef.current.get(tid);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(tid);
    }
    setToasts((prev) => prev.filter((t) => t.tid !== tid));
  }, []);

  const pushToast = useCallback((alert) => {
    const tid = `${alert.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { tid, alert }].slice(-MAX_TOASTS));
    const ms = alert.priority === "Critical" ? 10000 : 6000;
    toastTimersRef.current.set(tid, window.setTimeout(() => dismissToast(tid), ms));
  }, [dismissToast]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => { timers.forEach((t) => window.clearTimeout(t)); timers.clear(); };
  }, []);

  // Open a notification: mark it read and navigate to its related page.
  const openAlert = useCallback(async (alert) => {
    if (!alert) return;
    const existing = notificationsRef.current.find((n) => n.id === alert.id) || alert;
    if (!existing.is_read) {
      setNotifications((prev) => prev.map((n) => (n.id === alert.id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      markAlertRead(token, alert.id).catch(() => {});
    }
    const target = String(alert.action_url || "").replace(/^#/, "");
    if (target && onNavigateRef.current) onNavigateRef.current(target);
  }, [token]);

  // --- poll / fetch -------------------------------------------------------
  const fetchAlerts = useCallback(async () => {
    try {
      const data = await getAlerts(token, { limit: 50 });
      if (stoppedRef.current) return;
      const list = data.notifications || [];
      setNotifications(list);
      setUnreadCount(data.unread_count || 0);
      setError("");

      if (seenIdsRef.current === null) {
        // Baseline fetch — remember what already exists, never alert for history.
        seenIdsRef.current = new Set(list.map((n) => n.id));
        return;
      }
      const seen = seenIdsRef.current;
      const fresh = list.filter((n) => !seen.has(n.id));
      list.forEach((n) => seen.add(n.id));       // no await between filter and add => no duplicate alerts
      const unreadFresh = fresh.filter((n) => !n.is_read);
      if (unreadFresh.length === 0) return;

      // Highest priority first; sort is stable so ties keep the server's (newest-first) order.
      const ranked = [...unreadFresh].sort(
        (a, b) => (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0)
      );
      const top = ranked[0];
      const p = prefsRef.current;
      if (top.priority === "Critical") setCriticalPulse((c) => c + 1);

      // In-app toast for Medium and above (Low / informational stays quiet).
      ranked
        .filter((n) => (PRIORITY_RANK[n.priority] || 0) >= PRIORITY_RANK.Medium)
        .slice(0, MAX_TOASTS)
        .forEach((n) => pushToast(n));

      // Desktop notification only when the tab is not in front — otherwise the
      // toast above already tells the user and we'd be doubling up.
      const tabInFront = typeof document !== "undefined" && !document.hidden && document.hasFocus();
      if (p.desktopEnabled && !tabInFront) {
        ranked.slice(0, MAX_TOASTS).forEach((n) => {
          showDesktopNotification(n.title, n.message, () => { openAlert(n); });
        });
      }
    } catch (err) {
      if (!stoppedRef.current) setError(err.message);
    } finally {
      if (!stoppedRef.current) setLoading(false);
    }
  }, [token, openAlert, pushToast]);

  useEffect(() => {
    if (!canReceiveAlerts) {
      setLoading(false);
      return undefined;
    }
    stoppedRef.current = false;
    seenIdsRef.current = null;
    setLoading(true);
    fetchAlerts();
    const timer = setInterval(fetchAlerts, POLL_MS);
    function onVisible() { if (document.visibilityState === "visible") fetchAlerts(); }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stoppedRef.current = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [canReceiveAlerts, fetchAlerts]);

  // Alerts are silent, but chat message sounds share the same AudioContext, so
  // keep unlocking it on user interaction (browser autoplay policy).
  useEffect(() => {
    function unlock() {
      if (isAudioReady()) return;
      ensureAudio();
    }
    UNLOCK_EVENTS.forEach((evt) => window.addEventListener(evt, unlock, { capture: true, passive: true }));
    return () => {
      UNLOCK_EVENTS.forEach((evt) => window.removeEventListener(evt, unlock, { capture: true }));
    };
  }, []);

  // --- mutations ----------------------------------------------------------
  const markRead = useCallback(async (id) => {
    const existing = notificationsRef.current.find((n) => n.id === id);
    if (existing && !existing.is_read) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try { await markAlertRead(token, id); } catch { fetchAlerts(); }
  }, [token, fetchAlerts]);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() })));
    setUnreadCount(0);
    try { await markAllAlertsRead(token); } catch { fetchAlerts(); }
  }, [token, fetchAlerts]);

  const remove = useCallback(async (id) => {
    const existing = notificationsRef.current.find((n) => n.id === id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (existing && !existing.is_read) setUnreadCount((c) => Math.max(0, c - 1));
    try { await deleteAlert(token, id); } catch { fetchAlerts(); }
  }, [token, fetchAlerts]);

  // --- desktop toggle ----------------------------------------------------

  const requestDesktopPermission = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    try {
      const permission = await window.Notification.requestPermission();
      setDesktopPermission(permission);
      persistPrefs({ ...prefsRef.current, desktopEnabled: permission === "granted" });
      return permission;
    } catch {
      return "denied";
    }
  }, [persistPrefs]);

  const value = useMemo(() => ({
    notifications,
    unreadCount,
    loading,
    error,
    refresh: fetchAlerts,
    markRead,
    markAllRead,
    remove,
    openAlert,
    prefs,
    updatePreference,
    desktopSupported: desktopPermission !== "unsupported",
    desktopPermission,
    requestDesktopPermission,
    criticalPulse,
    canReceiveAlerts,
    navigate: (page) => onNavigateRef.current?.(page),
  }), [
    notifications, unreadCount, loading, error, fetchAlerts,
    markRead, markAllRead, remove, openAlert,
    prefs, updatePreference,
    desktopPermission, requestDesktopPermission, criticalPulse, canReceiveAlerts,
  ]);

  return (
    <AdminAlertsContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div className="alert-toast-stack" role="region" aria-label="New notifications">
          {toasts.map(({ tid, alert }) => (
            <div
              key={tid}
              className={`alert-toast prio-${priorityClass(alert.priority)}`}
              role={alert.priority === "Critical" ? "alert" : "status"}
            >
              <button
                type="button"
                className="alert-toast-main"
                onClick={() => { dismissToast(tid); openAlert(alert); }}
              >
                <span className="alert-toast-top">
                  <span className={`notif-prio-badge ${priorityClass(alert.priority)}`}>{alert.priority}</span>
                  <span className="alert-toast-cat">{eventLabel(alert.event_type)}</span>
                </span>
                <span className="alert-toast-title">{alert.title}</span>
                {alert.message && <span className="alert-toast-msg">{alert.message}</span>}
              </button>
              <button
                type="button"
                className="icon-btn alert-toast-close"
                onClick={() => dismissToast(tid)}
                aria-label="Dismiss notification"
              >
                <IconX size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </AdminAlertsContext.Provider>
  );
}

export function useAdminAlerts() {
  const ctx = useContext(AdminAlertsContext);
  if (!ctx) throw new Error("useAdminAlerts must be used within an AdminAlertsProvider");
  return ctx;
}
