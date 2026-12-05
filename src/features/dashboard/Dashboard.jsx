// Dashboard overview: KPIs, fleet hero, charts, security alerts, quick actions, recent activity. Auto-refreshes every 60s.

import { useEffect, useState } from "react";
import { BarChartCard } from "../../components/charts/BarChartCard";
import { DonutChartCard } from "../../components/charts/DonutChartCard";
import { HealthRing } from "../../components/charts/HealthRing";
import { KpiCard } from "../../components/common/KpiCard";
import {
  IconActivity,
  IconAlertTriangle,
  IconArrowRight,
  IconBarChart,
  IconBell,
  IconBuilding,
  IconCheckCircle,
  IconClock,
  IconFolder,
  IconScroll,
  IconUsers,
  IconMegaphone,
  IconPackage,
  IconRefresh,
  IconShieldAlert,
  IconShieldCheck,
  IconSmartphone,
  IconSparkles,
  IconUserPlus,
  IconWifi,
  IconWifiOff,
  IconZap,
} from "../../components/icons";
import { useChartTheme } from "../../hooks/useChartTheme";
import { percentOf } from "../../utils/numbers";
import {
  getDashboardActivity,
  getDashboardAlerts,
  getDashboardCharts,
  getDashboardSummary,
} from "./dashboardService";
import { formatDateTime, formatTime } from "../../utils/dateFormat";
import { getAuditLogs } from "../audit/auditService";
import { getDeviceRequests } from "../notifications/notificationService";
import { countUnseenRequests, markRequestsSeen } from "../../utils/requestsSeen";
import { deviceDisplayName } from "../../utils/deviceName";

export function DashboardOverview({ token, user, onNavigate, onOpenDevicesWithStatus }) {
  // Online / Offline cards open the device cards with that status filter.
  const openStatus = (status) => (onOpenDevicesWithStatus ? onOpenDevicesWithStatus(status) : onNavigate("devices"));
  const [summary, setSummary] = useState(null);
  const [charts, setCharts] = useState(null);
  const [activity, setActivity] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [requests, setRequests] = useState([]); // device requests (Organization Admin only)
  const [auditRows, setAuditRows] = useState([]); // recent audit logs (Organization Admin only)
  const [activityTab, setActivityTab] = useState("commands");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const chartTheme = useChartTheme();

  async function loadAll() {
    try {
      const [s, c, a, al] = await Promise.all([
        getDashboardSummary(token),
        getDashboardCharts(token),
        getDashboardActivity(token),
        getDashboardAlerts(token),
      ]);
      setSummary(s);
      setCharts(c);
      setActivity(a);
      setAlerts(al);
      if (!user.is_super_admin) {
        const [rq, au] = await Promise.all([
          getDeviceRequests(token).catch(() => ({ requests: [] })),
          user.role === "OrganizationAdmin" ? getAuditLogs(token, { limit: 20 }).catch(() => ({ logs: [] })) : Promise.resolve({ logs: [] }),
        ]);
        setRequests(rq.requests || []);
        setAuditRows(au.logs || []);
      }
      setLastUpdated(new Date());
      setError("");
    } catch (err) {
      setError("Unable to load dashboard data");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // FR-06: auto refresh every 60 seconds
    const interval = setInterval(loadAll, 60000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <section aria-busy="true">
        <h2>Dashboard</h2>
        <p className="dash-updated" style={{ marginBottom: "1rem" }}>Loading dashboard...</p>
        <div className="dash-loading">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" />)}
        </div>
      </section>
    );
  }
  if (error) return <section><h2>Dashboard</h2><p className="error-text">{error}</p></section>;

  const deviceStatusData = charts ? [
    { name: "Online", value: charts.device_status.online },
    { name: "Offline", value: charts.device_status.offline },
  ] : [];
  const complianceData = charts ? [
    { name: "Compliant", value: charts.policy_compliance.compliant },
    { name: "Non-Compliant", value: charts.policy_compliance.non_compliant },
  ] : [];

  const roleLabel = user.is_super_admin ? "Super Admin" : user.role === "DepartmentManager" ? "Department Manager" : "Organization Admin";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const onlinePct = percentOf(summary.online_devices, summary.total_devices);
  const offlinePct = percentOf(summary.offline_devices, summary.total_devices);
  const compliancePct = charts ? percentOf(charts.policy_compliance.compliant, (Number(charts.policy_compliance.compliant) || 0) + (Number(charts.policy_compliance.non_compliant) || 0)) : null;
  const avgBattery = charts?.device_health?.avg_battery;
  const isSA = !!user.is_super_admin;
  const isMgr = !isSA && user.role === "DepartmentManager"; // department-scoped view
  const isOrg = !isSA && !isMgr; // Organization Admin
  const unseenRequests = countUnseenRequests(token, requests);
  function openRequests() { markRequestsSeen(token, requests); onNavigate("notifications"); }
  const recentRequests = requests.filter((r) => Date.now() - new Date(r.created_at).getTime() < 7 * 24 * 60 * 60 * 1000);

  return (
    <section>
      <div className="dash-header-row">
        <div className="dash-greeting">
          <h2>{greeting}, {user.name}<IconSparkles size={20} className="greeting-spark" /></h2>
          <p className="dash-role-line">
            <span className="role-pill">{roleLabel}</span>
            {user.department_name && <span>{user.department_name}</span>}
            {!user.is_super_admin && user.organization_name && <span>· {user.organization_name}</span>}
          </p>
          {lastUpdated && (
            <p className="dash-updated" style={{ margin: "0.45rem 0 0" }}>
              <IconClock size={13} /> Last updated {formatTime(lastUpdated)} · auto-refreshes every minute
            </p>
          )}
        </div>
        <button className="ghost-dark" onClick={loadAll}><IconRefresh size={15} /> Refresh</button>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Total Devices" value={summary.total_devices} icon={IconSmartphone} tone="violet" onClick={() => onNavigate("devices")} />
        <KpiCard label="Online Devices" value={summary.online_devices} icon={IconWifi} tone="mint" hint={onlinePct != null ? `${onlinePct}% of fleet` : null} onClick={() => openStatus("online")} />
        <KpiCard label="Offline Devices" value={summary.offline_devices} icon={IconWifiOff} tone="rose" hint={offlinePct != null ? `${offlinePct}% of fleet` : null} onClick={() => openStatus("offline")} />
        {isSA ? (
          <>
            <KpiCard label="Organizations" value={summary.total_organizations} icon={IconBuilding} tone="cyan" onClick={() => onNavigate("org")} />
            <KpiCard label="Active Organizations" value={summary.active_organizations} icon={IconShieldCheck} tone="indigo" onClick={() => onNavigate("org")} />
            <KpiCard label="Suspended Organizations" value={summary.suspended_organizations} icon={IconAlertTriangle} tone="amber" onClick={() => onNavigate("org")} />
            <KpiCard label="Total Employees" value={summary.total_employees} icon={IconUsers} tone="peach" onClick={() => onNavigate("employees")} />
            <KpiCard label="Critical Events (7 days)" value={summary.critical_events_7d} icon={IconShieldAlert} tone="red" onClick={() => onNavigate("critical")} />
          </>
        ) : isMgr ? (
          <>
            <KpiCard label="Employees" value={summary.total_employees} icon={IconUsers} tone="peach" onClick={() => onNavigate("employees")} />
            <KpiCard label="Policy Violations" value={summary.policy_violations} icon={IconShieldAlert} tone="red" onClick={() => onNavigate("compliance")} />
            <KpiCard label="Pending Commands" value={summary.pending_commands} icon={IconZap} tone="amber" onClick={() => onNavigate("commands")} />
            <KpiCard label="Today's Alerts" value={summary.todays_alerts} icon={IconBell} tone="peach" onClick={() => onNavigate("alerts")} />
            <KpiCard label="Device Requests" value={recentRequests.length} icon={IconMegaphone} tone="rose" hint="last 7 days" badge={unseenRequests} onClick={openRequests} />
          </>
        ) : (
          <>
            <KpiCard label="Employees" value={summary.total_employees} icon={IconUsers} tone="peach" onClick={() => onNavigate("employees")} />
            <KpiCard label="Departments" value={summary.total_departments} icon={IconFolder} tone="cyan" onClick={() => onNavigate("departments")} />
            <KpiCard label="Active Policies" value={summary.active_policies} icon={IconShieldCheck} tone="indigo" onClick={() => onNavigate("policies")} />
            <KpiCard label="Policy Violations" value={summary.policy_violations} icon={IconShieldAlert} tone="red" onClick={() => onNavigate("compliance")} />
            <KpiCard label="Pending Commands" value={summary.pending_commands} icon={IconZap} tone="amber" onClick={() => onNavigate("commands")} />
            <KpiCard label="Today's Alerts" value={summary.todays_alerts} icon={IconBell} tone="peach" onClick={() => onNavigate("alerts")} />
            <KpiCard label="Device Requests" value={recentRequests.length} icon={IconMegaphone} tone="rose" hint="last 7 days" badge={unseenRequests} onClick={openRequests} />
          </>
        )}
      </div>

      <div className="dash-layout">
        <div className="dash-main-col">
          {/* Fleet overview hero — includes the Device Health (avg battery) figure */}
          <div className="dash-hero" style={isSA ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined}>
            <div>
              <div className="hero-eyebrow"><IconActivity size={14} /> {isMgr ? "Department overview" : "Fleet overview"}</div>
              <h3>{isMgr ? `${summary.department_name || "Your department"} — devices at a glance` : "Your devices at a glance"}</h3>
              <p>{isMgr ? "Live status of your department's devices, refreshed automatically from CyberNest." : "Live status of your managed fleet, refreshed automatically from CyberNest."}</p>
              <div className="hero-stats">
                <div className="hero-stat">
                  <strong>{summary.online_devices ?? "—"} / {summary.total_devices ?? "—"}</strong>
                  <span>Devices online</span>
                </div>
                {isSA ? (
                  <div className="hero-stat">
                    <strong>{summary.pending_devices ?? "—"}</strong>
                    <span>Pending enrollments</span>
                  </div>
                ) : (
                  <div className="hero-stat">
                    <strong>{compliancePct != null ? `${compliancePct}%` : "—"}</strong>
                    <span>Policy compliant</span>
                  </div>
                )}
                {isSA ? (
                  <div className="hero-stat">
                    <strong>{summary.active_organizations ?? "—"} / {summary.total_organizations ?? "—"}</strong>
                    <span>Active organizations</span>
                  </div>
                ) : (
                  <div className="hero-stat">
                    <strong>{summary.pending_commands ?? "—"}</strong>
                    <span>Pending commands</span>
                  </div>
                )}
              </div>
              <div className="hero-actions">
                <button className="hero-btn" onClick={() => onNavigate("devices")}>View devices <IconArrowRight size={15} /></button>
                <button className="hero-link" onClick={() => onNavigate("reports")}>Reports</button>
              </div>
            </div>
            {!isSA && <HealthRing value={avgBattery} label={isMgr ? "Average battery across department" : "Average battery across fleet"} chartTheme={chartTheme} />}
          </div>

          <div className="dash-card">
            <div className="card-header">
              <h3>Quick Actions</h3>
            </div>
            {isSA ? (
              <div className="quick-actions qa-tiles">
                <button className="tone-violet" onClick={() => onNavigate("org")}><span className="qa-icon"><IconBuilding size={19} /></span>Create Organization</button>
                <button className="tone-mint" onClick={() => onNavigate("departments")}><span className="qa-icon"><IconFolder size={19} /></span>View Departments</button>
                <button className="tone-indigo" onClick={() => onNavigate("devices")}><span className="qa-icon"><IconSmartphone size={19} /></span>View Devices</button>
                <button className="tone-rose" onClick={() => onNavigate("activity")}><span className="qa-icon"><IconScroll size={19} /></span>Audit Logs</button>
                <button className="tone-cyan" onClick={loadAll}><span className="qa-icon"><IconRefresh size={19} /></span>Refresh Dashboard</button>
                <button className="tone-amber" onClick={() => onNavigate("reports")}><span className="qa-icon"><IconBarChart size={19} /></span>Generate Report</button>
              </div>
            ) : isMgr ? (
              <div className="quick-actions qa-tiles">
                <button className="tone-violet" onClick={() => onNavigate("employees")}><span className="qa-icon"><IconSmartphone size={19} /></span>Assign Device</button>
                <button className="tone-amber" onClick={() => onNavigate("commands")}><span className="qa-icon"><IconZap size={19} /></span>View Commands</button>
                <button className="tone-rose" onClick={() => onNavigate("notifications")}><span className="qa-icon"><IconMegaphone size={19} /></span>Send Notification</button>
                <button className="tone-mint" onClick={() => onNavigate("compliance")}><span className="qa-icon"><IconCheckCircle size={19} /></span>Compliance</button>
                <button className="tone-indigo" onClick={() => onNavigate("reports")}><span className="qa-icon"><IconBarChart size={19} /></span>Generate Report</button>
              </div>
            ) : (
              <div className="quick-actions qa-tiles">
                <button className="tone-violet" onClick={() => onNavigate("devices")}><span className="qa-icon"><IconSmartphone size={19} /></span>Enroll Device</button>
                <button className="tone-mint" onClick={() => onNavigate("employees")}><span className="qa-icon"><IconUserPlus size={19} /></span>Add Employee</button>
                <button className="tone-indigo" onClick={() => onNavigate("policies")}><span className="qa-icon"><IconShieldCheck size={19} /></span>Create Policy</button>
                <button className="tone-cyan" onClick={() => onNavigate("applications")}><span className="qa-icon"><IconPackage size={19} /></span>Add Application</button>
                <button className="tone-rose" onClick={() => onNavigate("notifications")}><span className="qa-icon"><IconMegaphone size={19} /></span>Send Notification</button>
                <button className="tone-amber" onClick={() => onNavigate("activity")}><span className="qa-icon"><IconScroll size={19} /></span>Audit Logs</button>
                <button className="tone-mint" onClick={() => onNavigate("reports")}><span className="qa-icon"><IconBarChart size={19} /></span>Generate Report</button>
              </div>
            )}
          </div>
        </div>

        <div className="dash-side-col">
          <div className="dash-card">
            <div className="card-header">
              <div>
                <h3>{isSA ? "Critical Security Events" : "Security Alerts"}</h3>
                <p className="card-subtitle">{alerts.length > 0 ? (isSA ? `Latest ${alerts.length} across all organizations` : `${alerts.length} active`) : "All clear"}</p>
              </div>
              <button className="card-link" onClick={() => onNavigate(isSA ? "critical" : "alerts")}>View all</button>
            </div>
            {alerts.length === 0 && <p className="empty-state">{isSA ? "No critical events." : "No active alerts."}</p>}
            <div className="alert-scroll">
              {alerts.slice(0, 8).map((a, i) => (
                <div key={i} className="alert-card" style={{ marginBottom: "0.5rem" }}>
                  <span className="alert-icon"><IconAlertTriangle size={16} /></span>
                  <div>
                    <div className="alert-title">{a.device}</div>
                    <div className="alert-desc">{a.message}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {!isSA && (
            <div className="dash-card">
              <div className="card-header">
                <div>
                  <h3>Recent Device Requests</h3>
                  <p className="card-subtitle">{requests.length > 0 ? `${requests.length} from devices${unseenRequests ? ` · ${unseenRequests} new` : ""}` : "No requests"}</p>
                </div>
                <button className="card-link" onClick={openRequests}>View all</button>
              </div>
              {requests.length === 0 && <p className="empty-state">No unenroll or support requests.</p>}
              <div className="alert-scroll">
                {requests.slice(0, 6).map((r) => (
                  <div key={r.id} className="alert-card" style={{ marginBottom: "0.5rem" }}>
                    <span className="alert-icon"><IconMegaphone size={16} /></span>
                    <div>
                      <div className="alert-title">{r.type}</div>
                      <div className="alert-desc">{r.details || "—"} · {formatDateTime(r.created_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="chart-grid" style={{ marginBottom: "1.25rem" }}>
        <DonutChartCard
          title="Device Status"
          subtitle="Online vs offline right now"
          data={deviceStatusData}
          colors={chartTheme.series}
          centerLabel="devices"
        />
        <DonutChartCard
          title="Policy Compliance"
          subtitle="Across assigned devices"
          data={complianceData}
          colors={chartTheme.series}
          centerLabel="checked"
        />
        <BarChartCard
          title="Android Versions"
          subtitle="Devices per OS version"
          data={charts.android_versions}
          dataKeyX="version"
          gradientId="cnBarAndroid"
          gradient={chartTheme.barPrimary}
          chartTheme={chartTheme}
        />
        {!isMgr && (
        <BarChartCard
          title={isSA ? "Devices per Organization" : "Device Distribution (by Department)"}
          subtitle={isSA ? "Enrolled devices in each organization" : "Devices per department"}
          data={charts.device_distribution}
          dataKeyX="department"
          gradientId="cnBarDept"
          gradient={chartTheme.barSecondary}
          chartTheme={chartTheme}
        />
        )}
      </div>

      <div className="dash-card">
        <div className="card-header">
          <div>
            <h3>Recent Activities</h3>
            <p className="card-subtitle">{isSA ? "Latest activity across the platform" : isOrg && activityTab === "audit" ? "Latest audit log entries" : "Latest commands issued to devices"}</p>
          </div>
          {isOrg && (
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <button type="button" className={activityTab === "commands" ? "" : "ghost-dark"} onClick={() => setActivityTab("commands")}>Commands</button>
              <button type="button" className={activityTab === "audit" ? "" : "ghost-dark"} onClick={() => setActivityTab("audit")}>Audit Logs</button>
            </div>
          )}
        </div>
        {isOrg && activityTab === "audit" && (
          auditRows.length === 0 ? <p className="empty-state">No audit entries.</p> : (
            <div className="table-scroll"><table>
              <thead><tr><th>Time</th><th>Action</th><th>User</th></tr></thead>
              <tbody>
                {auditRows.map((l) => (
                  <tr key={l.id}>
                    <td className="mono" style={{ color: "var(--text-muted)" }}>{formatDateTime(l.created_at)}</td>
                    <td><span className="badge">{l.action}</span></td>
                    <td>{l.user_name || l.user_email || "System"}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )
        )}
        {!(isOrg && activityTab === "audit") && activity.length === 0 && <p className="empty-state">No recent activity.</p>}
        {!(isOrg && activityTab === "audit") && activity.length > 0 && (
          <div className="table-scroll"><table>
            <thead><tr><th>Time</th><th>Activity</th><th>{isSA ? "Organization / User" : "Device"}</th></tr></thead>
            <tbody>
              {activity.map((a) => (
                <tr key={a.id}>
                  <td className="mono" style={{ color: "var(--text-muted)" }}>{isSA ? formatDateTime(a.issued_at) : formatTime(a.issued_at)}</td>
                  <td><span className="badge">{a.command_type}</span></td>
                  <td>{isSA ? (a.employee_name || "—") : deviceDisplayName(a)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </section>
  );
}
