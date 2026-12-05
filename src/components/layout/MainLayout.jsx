// Authenticated app shell: sidebar + header + current page + toast.
//
// Also owns the data several pages share (device list and policies) and
// the toast used for command / action feedback.
import { useEffect, useRef, useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import AppRoutes from "../../routes/AppRoutes";
import { usePageNavigation } from "../../hooks/usePageNavigation";
import { getVisibleNavItems } from "../../config/navigation";
import { getRoleLabel } from "../../config/roles";
import { getUserInitials } from "../../utils/formatters";
import { getDevices, getDeviceStats } from "../../features/devices/deviceService";
import { getPolicies } from "../../features/policies/policyService";
import { getDeviceRequests } from "../../features/notifications/notificationService";
import { AdminAlertsProvider } from "../../features/notifications/AdminAlertsContext";
import { ChatProvider } from "../../features/chat/ChatContext";
import { AiSupportProvider } from "../../features/aiSupport/AiSupportContext";
import AiSupportWidget from "../../features/aiSupport/AiSupportWidget";
import { getSettings } from "../../features/settings/settingsService";
import { setDateSettings } from "../../utils/dateFormat";

export default function MainLayout({ token, user, onLogout, onUserUpdate }) {
  const [page, setPage] = usePageNavigation();

  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [policies, setPolicies] = useState([]);
  const [navOpen, setNavOpen] = useState(false);
  // Date/time display follows the organization's Settings → General; pages render once it is loaded.
  const [datePrefsReady, setDatePrefsReady] = useState(!!user.is_super_admin);

  async function loadPolicies() {
    try {
      const data = await getPolicies(token, { organization_id: user.organization_id, limit: 200 });
      setPolicies(data.policies);
    } catch (err) {
      // Non-critical — device list still works without policies
    }
  }

  const [deviceSearch, setDeviceSearch] = useState("");
  const [deviceStats, setDeviceStats] = useState(null);

  async function loadDevices(searchOverride) {
    setLoading(true);
    try {
      const params = { organization_id: user.organization_id, limit: 200 };
      const s = searchOverride !== undefined ? searchOverride : deviceSearch;
      if (s) params.search = s;
      const data = await getDevices(token, params);
      setDevices(data.devices);
      const stats = await getDeviceStats(token, user.organization_id);
      setDeviceStats(stats);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDevices();
    loadPolicies();
    if (!user.is_super_admin) {
      getSettings(token, user.organization_id)
        .then((s) => setDateSettings(s))
        .catch(() => {})
        .finally(() => setDatePrefsReady(true));
    }
  }, []);

  // Pop-up for new requests sent from devices (unenroll request, support ticket).
  // The first fetch only sets the baseline, so old requests don't pop up on login.
  const lastRequestId = useRef(null);
  useEffect(() => {
    if (user.is_super_admin || (user.role !== "OrganizationAdmin" && user.role !== "DepartmentManager")) return;
    let stopped = false;
    async function checkRequests() {
      try {
        const { requests } = await getDeviceRequests(token);
        if (stopped) return;
        const maxId = requests.reduce((m, r) => Math.max(m, r.id), 0);
        if (lastRequestId.current !== null) {
          const fresh = requests.filter((r) => r.id > lastRequestId.current);
          if (fresh.length > 0) {
            const r = fresh[0];
            showToast(`New ${r.type}${r.details ? ": " + r.details : ""}${fresh.length > 1 ? ` (+${fresh.length - 1} more)` : ""}`);
          }
        }
        if (lastRequestId.current === null || maxId > lastRequestId.current) lastRequestId.current = maxId;
      } catch (err) {
        // silent — retries on the next tick
      }
    }
    checkRequests();
    const timer = setInterval(checkRequests, 30000);
    return () => { stopped = true; clearInterval(timer); };
  }, []);

  // Mobile drawer: Escape se band ho, aur khula ho to page scroll lock rahe.
  useEffect(() => {
    document.body.style.overflow = navOpen ? "hidden" : "";
    const onKey = (e) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [navOpen]);

  function showToast(message, isError = false) {
    setToast({ message, isError });
    setTimeout(() => setToast(null), 3500);
  }

  // Every page's "Refresh" button also reloads the shared lists (devices,
  // policies), so no page is left showing stale data.
  function handleRefreshClick(e) {
    const btn = e.target.closest && e.target.closest("button");
    if (btn && btn.textContent.trim().endsWith("Refresh")) {
      loadDevices();
      loadPolicies();
    }
  }

  const visibleNavItems = getVisibleNavItems(user);
  const roleLabel = getRoleLabel(user);
  const userInitials = getUserInitials(user);

  return (
    <AdminAlertsProvider token={token} user={user} onNavigate={setPage}>
      <ChatProvider token={token} user={user} onNavigate={setPage}>
      <AiSupportProvider token={token} user={user}>
      <div className="app-shell">
        <Sidebar
          items={visibleNavItems}
          activeKey={page}
          onNavigate={(key) => { setPage(key); setNavOpen(false); }}
          mobileOpen={navOpen}
          onMobileClose={() => setNavOpen(false)}
          userName={user.name}
          roleLabel={roleLabel}
          userInitials={userInitials}
          userAvatar={user.avatar_url}
        />

        <div className="main-area" onClickCapture={handleRefreshClick}>
          <Header
            token={token}
            user={user}
            roleLabel={roleLabel}
            userInitials={userInitials}
            onLogout={onLogout}
            onMenuClick={() => setNavOpen(true)}
          />
          {datePrefsReady && <AppRoutes
            page={page}
            setPage={setPage}
            token={token}
            user={user}
            devices={devices}
            policies={policies}
            loadPolicies={loadPolicies}
            refreshShared={() => Promise.all([loadDevices(), loadPolicies()])}
            showToast={showToast}
            onUserUpdate={onUserUpdate}
          />}
        </div>

        {toast && (
          <div className={`toast ${toast.isError ? "toast-error" : ""}`}>
            {toast.message}
          </div>
        )}

        <AiSupportWidget token={token} />
      </div>
      </AiSupportProvider>
      </ChatProvider>
    </AdminAlertsProvider>
  );
}