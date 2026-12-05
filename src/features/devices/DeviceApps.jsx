// Device details -> Apps tab: installed apps with block / unblock / uninstall,
// filtered by All apps / Unblocked apps / Blocked apps (with counts).

import { useEffect, useState } from "react";
import { sendCommand } from "../commands/commandService";
import { getInstalledApps } from "./deviceService";

const APP_FILTERS = [
  { key: "all", label: "All apps" },
  { key: "unblocked", label: "Unblocked apps" },
  { key: "blocked", label: "Blocked apps" },
];

// Fallback for an older backend that does not send `protected` yet.
const AGENT_PACKAGE = "com.cybernest.agent";
const protectionOf = (app) => app.protected || (app.package_name === AGENT_PACKAGE ? "system" : null);

const COUNT_TAG = {
  marginLeft: "0.45rem",
  minWidth: "1.4rem",
  padding: "0.05rem 0.45rem",
  borderRadius: "999px",
  fontSize: "0.72rem",
  fontWeight: 700,
  background: "var(--surface-alt)",
  border: "1px solid var(--border)",
  color: "var(--text-muted)",
  display: "inline-block",
  textAlign: "center",
};

export function AppsPanel({ deviceUid, token, onClose, onCommandSent, embedded, readOnly }) {
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(null);
  const [requesting, setRequesting] = useState(false);
  const [filter, setFilter] = useState("all"); // all | unblocked | blocked

  function loadApps(silent = false) {
    if (!silent) setLoading(true);
    getInstalledApps(token, deviceUid)
      .then(setApps)
      .catch(() => {})
      .finally(() => { if (!silent) setLoading(false); });
  }

  useEffect(() => {
    loadApps();
  }, [deviceUid]);

  async function handleRequestUpdate() {
    setRequesting(true);
    try {
      await sendCommand(token, deviceUid, "list_apps");
      onCommandSent("Requested fresh app list from the device — wait a few seconds, then click Refresh list below.");
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setRequesting(false);
    }
  }

  async function handleAppAction(commandType, packageName) {
    setActing(packageName + commandType);
    try {
      await sendCommand(token, deviceUid, commandType, packageName);
      onCommandSent(`${commandType} sent for ${packageName}`);
      // Update the row right away so the status and button flip immediately...
      if (commandType === "block_app" || commandType === "unblock_app") {
        const newStatus = commandType === "block_app" ? "blocked" : "allowed";
        setApps((prev) => prev.map((a) => (a.package_name === packageName ? { ...a, status: newStatus } : a)));
      } else if (commandType === "uninstall_app") {
        setApps((prev) => prev.filter((a) => a.package_name !== packageName));
      }
      // ...then re-sync with what the device actually reported.
      setTimeout(() => loadApps(true), 5000);
    } catch (err) {
      onCommandSent(`Failed: ${err.message}`, true);
    } finally {
      setActing(null);
    }
  }

  const isBlocked = (a) => a.status === "blocked";
  const counts = {
    all: apps.length,
    unblocked: apps.filter((a) => !isBlocked(a)).length,
    blocked: apps.filter(isBlocked).length,
  };
  const visibleApps = filter === "all" ? apps : apps.filter((a) => (filter === "blocked" ? isBlocked(a) : !isBlocked(a)));

  const body = (
    <>
      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
        {!readOnly && (
          <button className="ghost-dark" onClick={handleRequestUpdate} disabled={requesting}>
            {requesting ? "Requesting..." : "Request update from device"}
          </button>
        )}
        <button className="ghost-dark" onClick={() => loadApps()}>Refresh list</button>
      </div>
      {!loading && apps.length > 0 && (
        <div className="tab-strip" style={{ marginBottom: "1rem" }}>
          {APP_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`tab-btn ${filter === f.key ? "active" : ""}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span style={COUNT_TAG}>{counts[f.key]}</span>
            </button>
          ))}
        </div>
      )}
      {loading && <p>Loading...</p>}
      {!loading && apps.length === 0 && (
        <p className="empty-state">
          No apps reported yet — click "Request update from device" first, wait a few seconds, then "Refresh list".
        </p>
      )}
      {!loading && apps.length > 0 && visibleApps.length === 0 && (
        <p className="empty-state">{filter === "blocked" ? "No blocked apps on this device." : "No unblocked apps on this device."}</p>
      )}
      {!loading && visibleApps.length > 0 && (
        <div className="table-scroll"><table>
          <thead>
            <tr>
              <th>App</th>
              <th>Package</th>
              <th>Status</th>
              {!readOnly && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {visibleApps.map((app) => (
              <tr key={app.id}>
                <td>{app.app_name || "—"}</td>
                <td className="mono">{app.package_name}</td>
                <td>{app.status}</td>
                {!readOnly && protectionOf(app) && (
                  <td className="actions">
                    {app.status === "blocked" && (
                      <button
                        disabled={acting !== null}
                        onClick={() => handleAppAction("unblock_app", app.package_name)}
                      >
                        {acting === app.package_name + "unblock_app" ? "..." : "Unblock"}
                      </button>
                    )}
                    <span
                      className="badge setup"
                      title={protectionOf(app) === "system"
                        ? "The CyberNest Agent manages this phone — it cannot be blocked or uninstalled"
                        : "Installed by the organization's Policy Template — only the Super Admin can remove it"}
                    >
                      {protectionOf(app) === "system" ? "System Protected" : "Policy Template"}
                    </span>
                  </td>
                )}
                {!readOnly && !protectionOf(app) && (
                  <td className="actions">
                    {app.status === "blocked" ? (
                      <button
                        disabled={acting !== null}
                        onClick={() => handleAppAction("unblock_app", app.package_name)}
                      >
                        {acting === app.package_name + "unblock_app" ? "..." : "Unblock"}
                      </button>
                    ) : (
                      <button
                        disabled={acting !== null}
                        onClick={() => handleAppAction("block_app", app.package_name)}
                      >
                        {acting === app.package_name + "block_app" ? "..." : "Block"}
                      </button>
                    )}
                    <button
                      className="danger"
                      disabled={acting !== null}
                      onClick={() => handleAppAction("uninstall_app", app.package_name)}
                    >
                      {acting === app.package_name + "uninstall_app" ? "..." : "Uninstall"}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  );

  if (embedded) return body;

  return (
    <section className="history-panel">
      <div className="history-header">
        <h2 style={{ border: "none", margin: 0 }}>
          Installed apps — <span className="mono">{deviceUid}</span>
        </h2>
        <button className="ghost-dark" onClick={onClose}>Close</button>
      </div>
      {body}
    </section>
  );
}
