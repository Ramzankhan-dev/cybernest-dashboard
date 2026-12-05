// Device Map (Super Admin + Organization Admin): every accessible device on one OpenStreetMap map.
//
// Green marker = online (heartbeat within 90 s), red marker = offline. Position = the device's last
// known GPS fix (reported by the existing Locate command / geofence events). A device with no fix is
// listed below the map instead of being given a made-up position.
// Access control is enforced by GET /api/devices/map on the backend; this page only presents the result.

import { useCallback, useEffect, useRef, useState } from "react";
import { KpiCard } from "../../components/common/KpiCard";
import { RefreshButton } from "../../components/common/RefreshButton";
import { IconAlertTriangle, IconMapPin, IconSmartphone, IconWifi, IconWifiOff } from "../../components/icons";
import { formatDateTime, formatTime } from "../../utils/dateFormat";
import { DeviceDetailsView } from "../devices/DeviceDetails";
import { getDevices } from "../devices/deviceService";
import { DeviceMapCanvas } from "./DeviceMapCanvas";
import { getDeviceMap } from "./deviceMapService";
import { formatAge } from "./deviceMapUtils";
import "./DeviceMap.css";

const AUTO_REFRESH_MS = 30000;
const EMPTY_FILTERS = { organization_id: "", department_id: "", status: "all" };

export function DeviceMapView({ token, user, policies, showToast }) {
  const isSuperAdmin = !!user.is_super_admin;
  const isManager = !isSuperAdmin && user.role === "DepartmentManager"; // sees only their own department (enforced on the backend)

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [options, setOptions] = useState({ organizations: [], departments: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [fitSignal, setFitSignal] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [details, setDetails] = useState(null); // full device row for the existing Device Details view
  const [openingUid, setOpeningUid] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const requestId = useRef(0);

  // Full screen map: Esc exits, and the page behind stops scrolling while it is open.
  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setFullscreen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [fullscreen]);

  // Debounce the search box so we don't hit the API on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async ({ refit = false, silent = false } = {}) => {
    const id = ++requestId.current;
    if (!silent) setLoading(true);
    try {
      const result = await getDeviceMap(token, {
        organization_id: isSuperAdmin ? filters.organization_id : "", // an Organization Admin's org always comes from their login on the server
        department_id: isManager ? "" : filters.department_id, // a manager's department always comes from their login on the server
        status: filters.status,
        search,
      });
      if (id !== requestId.current) return; // a newer request superseded this one
      setData(result);
      setOptions({ organizations: result.filters.organizations || [], departments: result.filters.departments || [] });
      setError("");
      setFetchedAt(Date.now());
      if (refit) setFitSignal((n) => n + 1);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err.message);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [token, isSuperAdmin, isManager, filters, search]);

  // First load and every filter / search change: reload and re-fit the map to the markers.
  useEffect(() => { load({ refit: true }); }, [load]);

  // Optional auto refresh every 30 s — paused while the tab is hidden or Device Details is open.
  useEffect(() => {
    if (!autoRefresh || details) return undefined;
    const timer = setInterval(() => { if (!document.hidden) load({ silent: true }); }, AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [autoRefresh, details, load]);

  function setFilter(key, value) {
    setFilters((f) => ({ ...f, [key]: value, ...(key === "organization_id" ? { department_id: "" } : {}) }));
  }

  function clearFilters() {
    setFilters(EMPTY_FILTERS);
    setSearchInput("");
    setSearch("");
  }

  // "View Device Details" reuses the existing Device Details screen. It needs the full device record,
  // which the existing devices endpoint already provides (and re-checks the caller's access to).
  async function openDetails(deviceUid) {
    const listed = (data?.devices || []).find((d) => d.device_uid === deviceUid);
    setOpeningUid(deviceUid);
    try {
      const result = await getDevices(token, { organization_id: listed?.organization_id, search: deviceUid, limit: 20 });
      const full = result.devices.find((d) => d.device_uid === deviceUid);
      if (!full) throw new Error("Device not found — it may have been removed.");
      setDetails(full);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setOpeningUid(null);
    }
  }

  function closeDetails() {
    setDetails(null);
    load({ silent: true }); // a command sent from Details (e.g. Locate) may have changed the data
  }

  const devices = data?.devices || [];
  const summary = data?.summary || { total: 0, online: 0, offline: 0, without_location: 0 };
  const located = devices.filter((d) => d.has_location);
  const unlocated = devices.filter((d) => !d.has_location);
  const filtersActive = !!(filters.organization_id || (!isManager && filters.department_id) || filters.status !== "all" || search);
  const noDevicesAtAll = data && summary.total === 0 && !filtersActive;
  const departmentLabel = (d) => {
    if (!isSuperAdmin || filters.organization_id) return d.name;
    const org = options.organizations.find((o) => String(o.id) === String(d.organization_id));
    return org ? `${d.name} (${org.name})` : d.name;
  };

  return (
    <>
      {details && (
        <DeviceDetailsView
          device={details}
          token={token}
          policies={policies}
          onCommandSent={showToast}
          onClose={closeDetails}
          readOnly={isSuperAdmin}
        />
      )}

      {/* Kept mounted (just hidden) while Device Details is open, so the map keeps its zoom and position. */}
      <section className="dm-page" style={details ? { display: "none" } : undefined}>
        <div className="dash-header-row">
          <div>
            <h2 style={{ border: "none", margin: 0 }}>Device Map</h2>
            <p className="dm-subtitle">{isManager ? "Your department's devices — " : ""}Monitor the geographical distribution and live connectivity status of managed devices.</p>
          </div>
        </div>

        <div className="kpi-grid">
          <KpiCard label="Total Devices" value={summary.total} icon={IconSmartphone} tone="violet" onClick={() => setFilter("status", "all")} />
          <KpiCard label="Online Devices" value={summary.online} icon={IconWifi} tone="mint" hint="Heartbeat in the last 90 s" onClick={() => setFilter("status", "online")} />
          <KpiCard label="Offline Devices" value={summary.offline} icon={IconWifiOff} tone="rose" hint="No heartbeat for 90 s+" onClick={() => setFilter("status", "offline")} />
          <KpiCard label="Devices Without Location" value={summary.without_location} icon={IconMapPin} tone="amber" hint="No GPS fix reported yet" />
        </div>

        <div className="dm-filters dash-card">
          {isSuperAdmin && (
            <label className="dm-field">
              <span>Organization</span>
              <select value={filters.organization_id} onChange={(e) => setFilter("organization_id", e.target.value)}>
                <option value="">All organizations</option>
                {options.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          )}
          {!isManager && <label className="dm-field">
            <span>Department</span>
            <select value={filters.department_id} onChange={(e) => setFilter("department_id", e.target.value)}>
              <option value="">All departments</option>
              <option value="unassigned">Unassigned</option>
              {options.departments.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d)}</option>)}
            </select>
          </label>}
          <label className="dm-field dm-field--grow">
            <span>Search</span>
            <input
              type="text"
              placeholder="Device name, employee or device ID"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <label className="dm-field">
            <span>Status</span>
            <select value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
              <option value="all">All</option>
              <option value="online">Online</option>
              <option value="offline">Offline</option>
            </select>
          </label>
          <div className="dm-filter-actions">
            <RefreshButton onRefresh={() => load({ silent: true })} />
            {filtersActive && <button type="button" className="ghost-dark" onClick={clearFilters}>Clear</button>}
          </div>
          <div className="dm-meta">
            <label className="dm-check">
              <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
              Auto-refresh every 30 s
            </label>
            {data && <span>Updated {formatTime(fetchedAt)}</span>}
          </div>
        </div>

        {error && (
          <div className="dm-banner dm-banner--error" role="alert">
            <span>{error}{data ? " — showing the last data that loaded." : ""}</span>
            <button type="button" className="ghost-dark" onClick={() => load()}>Retry</button>
          </div>
        )}
        {data?.truncated && (
          <div className="dm-banner">Very large fleet — showing the first {devices.length} of {data.totalMatching} matching devices. Narrow the filters to see the rest.</div>
        )}

        <div className={`dm-map-card${fullscreen ? " dm-map-card--full" : ""}`}>
          <DeviceMapCanvas
            devices={devices}
            isSuperAdmin={isSuperAdmin}
            fetchedAt={fetchedAt}
            fitSignal={fitSignal}
            visible={!details}
            layoutKey={fullscreen}
            onViewDetails={openDetails}
          />

          <div className="dm-legend" aria-hidden="true">
            <span><i className="dm-swatch dm-swatch--online" /> Online</span>
            <span><i className="dm-swatch dm-swatch--offline" /> Offline</span>
          </div>
          <div className="dm-map-actions">
            <button type="button" className="ghost-dark" onClick={() => setFitSignal((n) => n + 1)} disabled={located.length === 0}>
              Fit all devices
            </button>
            <button type="button" className="ghost-dark" onClick={() => setFullscreen((v) => !v)} aria-pressed={fullscreen}>
              {fullscreen ? "Exit full screen" : "Full screen"}
            </button>
          </div>

          {loading && <div className="dm-overlay"><p>Loading device locations…</p></div>}
          {!loading && !error && data && located.length === 0 && (
            <div className="dm-overlay dm-overlay--soft">
              <p>
                {noDevicesAtAll
                  ? "No registered devices yet."
                  : devices.length === 0
                    ? "No devices match your filters."
                    : "None of these devices has reported a location yet."}
              </p>
              {filtersActive && <button type="button" onClick={clearFilters}>Clear filters</button>}
            </div>
          )}
          {!loading && error && !data && (
            <div className="dm-overlay dm-overlay--soft">
              <p>The device map could not be loaded.</p>
              <button type="button" onClick={() => load()}>Try again</button>
            </div>
          )}
        </div>

        <p className="dm-note">
          Markers show each device's last known position. A position is only updated when the device reports one
          (Locate command or geofence event) — the 30-second heartbeat keeps the online/offline colour current but carries no GPS fix.
        </p>

        {unlocated.length > 0 && (
          <div className="dash-card dm-unknown">
            <div className="card-header">
              <div>
                <h3><IconAlertTriangle size={16} /> Unknown location ({unlocated.length})</h3>
                <p className="card-subtitle">These devices have never reported GPS coordinates, so they can't be placed on the map.</p>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Device</th>
                    <th>Employee</th>
                    <th>Department</th>
                    {isSuperAdmin && <th>Organization</th>}
                    <th>Status</th>
                    <th>Battery</th>
                    <th>Last heartbeat</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {unlocated.map((d) => (
                    <tr key={d.device_uid}>
                      <td><strong>{d.device_name}</strong><br /><span className="mono dm-small">{d.device_uid}</span></td>
                      <td>{d.employee_name || "Unassigned"}</td>
                      <td>{d.department_name || "Unassigned"}</td>
                      {isSuperAdmin && <td>{d.organization_name}</td>}
                      <td><span className={`badge ${d.is_online ? "active" : "suspended"}`}>{d.is_online ? "ONLINE" : "OFFLINE"}</span></td>
                      <td>{d.battery_level !== null && d.battery_level !== undefined ? `${d.battery_level}%` : "—"}</td>
                      <td>{d.last_seen ? <>{formatDateTime(d.last_seen)} <span className="dm-small">({formatAge((d.last_seen_age_seconds ?? 0) + (Date.now() - fetchedAt) / 1000)})</span></> : "Never"}</td>
                      <td>
                        <button type="button" className="ghost-dark" disabled={openingUid === d.device_uid} onClick={() => openDetails(d.device_uid)}>
                          {openingUid === d.device_uid ? "Opening…" : "View Device Details"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
