// Devices filtered by status — opened from the dashboard's Online / Offline
// Devices cards. Shows the matching device cards directly (no department
// picker first), for Super Admin (all organizations), Organization Admin and
// Department Manager. Status can be switched or cleared, and narrowed by
// organization / department and search.

import { useEffect, useState } from "react";
import { RefreshButton } from "../../components/common/RefreshButton";
import { getDepartments } from "../departments/departmentService";
import { getAllOrganizations } from "../organizations/organizationService";
import { DeviceCard } from "./DeviceCard";
import { DeviceDetailsView } from "./DeviceDetails";
import { getDevices } from "./deviceService";

const STATUS_LABEL = { online: "Online", offline: "Offline" };

export function DevicesStatusView({ token, policies, user, status, onChangeStatus, onClear, showToast }) {
  const isSuperAdmin = !!user?.is_super_admin;
  const isManager = user?.role === "DepartmentManager";
  const [devices, setDevices] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [orgs, setOrgs] = useState([]);
  const [orgId, setOrgId] = useState(""); // Super Admin: "" = all organizations
  const [departments, setDepartments] = useState([]);
  const [departmentId, setDepartmentId] = useState(""); // "" = all, "unassigned", or an id
  const [ready, setReady] = useState(!isManager); // manager waits for their department
  const [detailsDeviceUid, setDetailsDeviceUid] = useState(null);

  // Filter choices
  useEffect(() => {
    if (isSuperAdmin) {
      getAllOrganizations(token, { limit: 100 }).then((data) => setOrgs(data.organizations || [])).catch(() => {});
      return;
    }
    getDepartments(token, { organization_id: user.organization_id, limit: 100 })
      .then((data) => {
        const list = data.departments || [];
        setDepartments(list);
        // The dashboard counts a manager's own department — start there.
        if (isManager && list[0]) setDepartmentId(String(list[0].id));
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  // Super Admin: departments of the chosen organization
  useEffect(() => {
    if (!isSuperAdmin) return;
    setDepartmentId("");
    if (!orgId) { setDepartments([]); return; }
    getDepartments(token, { organization_id: orgId, limit: 100 })
      .then((data) => setDepartments(data.departments || []))
      .catch(() => setDepartments([]));
  }, [orgId]);

  function load(searchOverride) {
    setLoading(true);
    const params = { status, limit: 200 };
    if (isSuperAdmin) { if (orgId) params.organization_id = orgId; }
    else params.organization_id = user.organization_id;
    if (departmentId) params.department_id = departmentId;
    const s = searchOverride !== undefined ? searchOverride : search;
    if (s.trim()) params.search = s.trim();
    return getDevices(token, params)
      .then((data) => { setDevices(data.devices || []); setTotal(data.total || 0); setError(""); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { if (ready) load(); }, [status, orgId, departmentId, ready]);

  if (detailsDeviceUid) {
    return (
      <DeviceDetailsView
        device={devices.find((d) => d.device_uid === detailsDeviceUid)}
        token={token}
        policies={policies}
        onCommandSent={showToast}
        onClose={() => { setDetailsDeviceUid(null); load(); }}
        readOnly={isSuperAdmin}
      />
    );
  }

  const label = STATUS_LABEL[status] || status;

  return (
    <section>
      <div className="dash-header-row">
        <h2 style={{ border: "none", margin: 0 }}>{label} Devices</h2>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <RefreshButton onRefresh={() => load()} />
          <button className="ghost-dark" onClick={onClear}>Clear status filter</button>
        </div>
      </div>

      <div className="policy-panel" style={{ marginBottom: "1rem", display: "flex", flexWrap: "wrap", gap: "0.6rem", alignItems: "center" }}>
        <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Status:</span>
        {["online", "offline"].map((s) => (
          <button
            key={s}
            type="button"
            className={s === status ? "" : "ghost-dark"}
            aria-pressed={s === status}
            onClick={() => s !== status && onChangeStatus(s)}
          >
            {s === status ? "✓ " : ""}{STATUS_LABEL[s]}
          </button>
        ))}

        {isSuperAdmin && (
          <select value={orgId} onChange={(e) => setOrgId(e.target.value)} style={{ maxWidth: "240px" }}>
            <option value="">All organizations</option>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        {(!isSuperAdmin || orgId) && (
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} style={{ maxWidth: "240px" }}>
            {!isManager && <option value="">All departments</option>}
            {departments.map((d) => <option key={d.id} value={String(d.id)}>{d.name}</option>)}
            <option value="unassigned">Unassigned devices</option>
          </select>
        )}

        <form onSubmit={(e) => { e.preventDefault(); load(); }} style={{ display: "flex", gap: "0.5rem", flex: "1 1 260px" }}>
          <input type="text" placeholder="Search by device, IMEI, or user..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="submit">Filter</button>
        </form>
      </div>

      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", margin: "0 0 0.8rem" }}>
        Showing <span className={`badge ${status === "online" ? "active" : "setup"}`}>{label}</span> devices
        {isSuperAdmin && !orgId ? " across all organizations" : ""} — {total} found
      </p>

      {loading && <p>Loading...</p>}
      {error && <p className="error-text">{error}</p>}
      {!loading && !error && devices.length === 0 && <p className="empty-state">No {label.toLowerCase()} devices.</p>}
      {!loading && devices.length > 0 && (
        <div className="report-grid">
          {devices.map((d) => (
            <DeviceCard
              key={d.id}
              device={d}
              token={token}
              onView={setDetailsDeviceUid}
              onCommandSent={showToast}
              onRemoved={() => load()}
              readOnly={isSuperAdmin}
            />
          ))}
        </div>
      )}
    </section>
  );
}
