// Pre-approved (company-owned) devices — Organization Admin only.

import { BASE_URL, authHeaders } from "../../services/apiClient";

async function request(token, method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// status: "available" (QR dropdown) | "enrolled" | undefined (all)
export function getPreApprovedDevices(token, status) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return request(token, "GET", `/api/pre-approved-devices${qs}`);
}

export function addPreApprovedDevice(token, { device_name, serial_number, imei }) {
  return request(token, "POST", "/api/pre-approved-devices", { device_name, serial_number, imei });
}

// csvText: contents of a .csv file with header device_name,serial_number,imei
export function importPreApprovedCsv(token, csvText) {
  return request(token, "POST", "/api/pre-approved-devices/import", { csv: csvText });
}

// rows: spreadsheet rows read from an .xlsx / .xls file (first row = header)
export function importPreApprovedRows(token, rows) {
  return request(token, "POST", "/api/pre-approved-devices/import", { rows });
}

export function deletePreApprovedDevice(token, id) {
  return request(token, "DELETE", `/api/pre-approved-devices/${id}`);
}
