// Device Map: one call that returns every device the signed-in admin may see, with its last-known location.

import { BASE_URL, authHeaders } from "../../services/apiClient";

const PAGE_SIZE = 1000;
const MAX_PAGES = 10; // safety cap: 10 000 devices on one map

async function requestPage(token, params, page) {
  const qs = new URLSearchParams({ ...params, page, limit: PAGE_SIZE }).toString();
  let res;
  try {
    res = await fetch(`${BASE_URL}/api/devices/map?${qs}`, { headers: authHeaders(token) });
  } catch (err) {
    throw new Error("Cannot reach the server. Check your internet connection and try again.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch (err) {
    // non-JSON body (e.g. a proxy error page) — handled below
  }
  if (!res.ok) throw new Error((data && data.error) || `Failed to load the device map (HTTP ${res.status})`);
  if (!data) throw new Error("The server sent an unreadable response");
  return data;
}

// params: { organization_id?, department_id?, search?, status? } — empty values are dropped.
// The organization is always enforced by the backend from the login token;
// organization_id only narrows the view for a Super Admin.
export async function getDeviceMap(token, params = {}) {
  const clean = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== "" && v !== null && v !== undefined && !(k === "status" && v === "all")) clean[k] = v;
  });

  const first = await requestPage(token, clean, 1);
  let devices = first.devices;
  const totalPages = Math.min(first.pagination.total_pages, MAX_PAGES);
  for (let page = 2; page <= totalPages; page += 1) {
    const next = await requestPage(token, clean, page);
    devices = devices.concat(next.devices);
  }
  return {
    devices,
    summary: first.summary,
    filters: first.filters || { departments: [], organizations: [] },
    totalMatching: first.pagination.total_matching,
    truncated: first.pagination.total_pages > MAX_PAGES,
    generatedAt: first.generated_at,
  };
}
