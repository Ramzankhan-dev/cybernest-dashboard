// The interactive map: OpenStreetMap tiles, green/red markers, clustering, popups.
// Markers are updated in place when new data arrives, so an open popup, the zoom level and the
// cluster the admin expanded all survive the 30-second auto refresh.

import { useEffect, useRef } from "react";
import L from "./leafletSetup";
import "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { formatDateTime } from "../../utils/dateFormat";
import { formatAge, formatCoords, isLocationStale } from "./deviceMapUtils";

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function pinIcon(online) {
  return L.divIcon({
    className: "dm-pin-wrap",
    html: `<span class="dm-pin ${online ? "dm-pin--online" : "dm-pin--offline"}"><span class="dm-pin-dot"></span></span>`,
    iconSize: [30, 40],
    iconAnchor: [15, 39],
    popupAnchor: [0, -36],
  });
}

// Cluster bubble: ring = share of online (green) vs offline (red) devices inside it.
function clusterIcon(cluster) {
  const children = cluster.getAllChildMarkers();
  const online = children.filter((m) => m.options.isOnline).length;
  const pct = children.length ? Math.round((online / children.length) * 100) : 0;
  return L.divIcon({
    className: "dm-cluster-wrap",
    html: `<span class="dm-cluster" style="--online:${pct}%"><span class="dm-cluster-count">${children.length}</span></span>`,
    iconSize: [44, 44],
  });
}

// Everything the marker/popup displays; if it is unchanged the marker is left alone.
function deviceSignature(d) {
  return [d.lat, d.lng, d.is_online, d.battery_level, d.last_seen, d.location_updated_at, d.device_name, d.employee_name, d.department_name, d.organization_name].join("|");
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

// Built with DOM nodes + textContent, never innerHTML, so device / employee names can't inject markup.
function buildPopup(device, { isSuperAdmin, fetchedAt, onViewDetails }) {
  const elapsed = (Date.now() - fetchedAt) / 1000;
  const root = el("div", "dm-popup");

  const head = el("div", "dm-popup-head");
  head.appendChild(el("strong", "dm-popup-title", device.device_name || "Unknown device"));
  head.appendChild(el("span", `dm-status dm-status--${device.is_online ? "online" : "offline"}`, device.is_online ? "Online" : "Offline"));
  root.appendChild(head);

  const stale = isLocationStale(device, elapsed);
  const rows = [
    ["Device ID", device.device_identifier || "—"],
    ["Device UID", device.device_uid],
    ["Employee", device.employee_name || "Unassigned"],
    ["Department", device.department_name || "Unassigned"],
  ];
  if (isSuperAdmin) rows.push(["Organization", device.organization_name || "—"]);
  rows.push(
    ["Battery", device.battery_level !== null && device.battery_level !== undefined ? `${device.battery_level}%` : "—"],
    ["Last known location", formatCoords(device.lat, device.lng)],
    [
      "Location updated",
      device.location_updated_at
        ? `${formatDateTime(device.location_updated_at)} (${formatAge((device.location_age_seconds ?? 0) + elapsed)})`
        : "—",
    ],
    [
      "Last heartbeat",
      device.last_seen
        ? `${formatDateTime(device.last_seen)} (${formatAge((device.last_seen_age_seconds ?? 0) + elapsed)})`
        : "Never",
    ],
  );

  const list = el("dl", "dm-popup-list");
  rows.forEach(([label, value]) => {
    list.appendChild(el("dt", null, label));
    list.appendChild(el("dd", label === "Device UID" || label === "Last known location" ? "mono" : null, value));
  });
  root.appendChild(list);

  if (stale) {
    root.appendChild(el("p", "dm-popup-note dm-popup-note--warn", "Stale location — this is the last position the device reported, and it may have moved since."));
  } else if (!device.is_online) {
    root.appendChild(el("p", "dm-popup-note", "Device is offline — showing its last known location."));
  }

  const btn = el("button", "dm-popup-btn", "View Device Details");
  btn.type = "button";
  btn.addEventListener("click", () => onViewDetails(device.device_uid));
  root.appendChild(btn);
  return root;
}

export function DeviceMapCanvas({ devices, isSuperAdmin, fetchedAt, fitSignal, visible, layoutKey, onViewDetails }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const clusterRef = useRef(null);
  const markersRef = useRef(new Map()); // device_uid -> { marker: L.Marker, sig: string }
  const lastFitRef = useRef(null);
  const onViewDetailsRef = useRef(onViewDetails);
  onViewDetailsRef.current = onViewDetails;

  // Create the map once.
  useEffect(() => {
    const map = L.map(containerRef.current, { zoomControl: true, worldCopyJump: true, minZoom: 2 }).setView([25, 20], 2);
    L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 48,
      iconCreateFunction: clusterIcon,
    });
    map.addLayer(cluster);
    mapRef.current = map;
    clusterRef.current = cluster;
    const markers = markersRef.current;
    // Re-measure whenever the container changes size (full screen, sidebar collapse, window resize).
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(containerRef.current);
    return () => {
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
      markers.clear();
    };
  }, []);

  // The container is hidden (display: none) while Device Details is open; Leaflet must re-measure when it comes back.
  useEffect(() => {
    if (visible && mapRef.current) setTimeout(() => mapRef.current && mapRef.current.invalidateSize(), 50);
  }, [visible]);

  // Entering / leaving full screen: re-measure, and keep the open popup in view.
  useEffect(() => {
    const t = setTimeout(() => mapRef.current && mapRef.current.invalidateSize(), 80);
    return () => clearTimeout(t);
  }, [layoutKey]);

  // Sync markers with the latest data.
  useEffect(() => {
    const cluster = clusterRef.current;
    if (!cluster) return;
    const popupOptions = { isSuperAdmin, fetchedAt, onViewDetails: (uid) => onViewDetailsRef.current(uid) };
    const wanted = new Map(devices.filter((d) => d.has_location).map((d) => [d.device_uid, d]));

    // remove markers that are gone (device deleted / filtered out)
    const stale = [];
    markersRef.current.forEach((entry, uid) => { if (!wanted.has(uid) && !entry.marker.isPopupOpen()) stale.push(uid); });
    stale.forEach((uid) => { cluster.removeLayer(markersRef.current.get(uid).marker); markersRef.current.delete(uid); });

    const added = [];
    const iconChanged = [];
    wanted.forEach((d, uid) => {
      const sig = deviceSignature(d);
      const entry = markersRef.current.get(uid);
      if (entry) {
        if (entry.sig === sig) return; // nothing changed: do not touch the marker or its popup
        // Never modify a marker whose popup is open (it would re-pan the map or close the popup).
        // The next refresh applies the change after the admin closes the popup.
        if (entry.marker.isPopupOpen()) return;
        const { marker } = entry;
        const moved = marker.getLatLng().lat !== d.lat || marker.getLatLng().lng !== d.lng;
        const onlineChanged = marker.options.isOnline !== d.is_online;
        marker.options.isOnline = d.is_online;
        marker.options.title = d.device_name || d.device_uid;
        if (onlineChanged) marker.setIcon(pinIcon(d.is_online));
        marker.getPopup().setContent(buildPopup(d, popupOptions));
        if (moved) {
          // the cluster group does not notice a plain setLatLng: remove, move, re-add
          cluster.removeLayer(marker);
          marker.setLatLng([d.lat, d.lng]);
          added.push(marker);
        } else if (onlineChanged) {
          iconChanged.push(marker);
        }
        entry.sig = sig;
      } else {
        const marker = L.marker([d.lat, d.lng], { icon: pinIcon(d.is_online), isOnline: d.is_online, title: d.device_name || d.device_uid, riseOnHover: true });
        marker.bindPopup(buildPopup(d, popupOptions), { maxWidth: 320, minWidth: 250, closeOnClick: false, autoPanPadding: [30, 60] });
        markersRef.current.set(uid, { marker, sig });
        added.push(marker);
      }
    });
    if (added.length) cluster.addLayers(added);
    if (iconChanged.length) cluster.refreshClusters(iconChanged); // only when an online/offline colour really changed
  }, [devices, isSuperAdmin, fetchedAt]);

  // Zoom to include every marker — on first data and whenever the filters change (not on every auto refresh).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitSignal === lastFitRef.current) return;
    const points = devices.filter((d) => d.has_location).map((d) => [d.lat, d.lng]);
    if (points.length === 0) return;
    lastFitRef.current = fitSignal;
    map.invalidateSize();
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15 });
  }, [devices, fitSignal]);

  return <div ref={containerRef} className="dm-map" role="application" aria-label="Map of managed devices" />;
}
