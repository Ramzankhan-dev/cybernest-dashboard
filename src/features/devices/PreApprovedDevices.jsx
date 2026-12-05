// Modal: Pre-Approved Devices (Organization Admin only).
// Company-owned phones registered before enrollment — manual entry, CSV or Excel.
// A QR code bound to one of them only enrolls a phone whose Serial Number
// (and IMEI, if registered) matches.

import { useEffect, useRef, useState } from "react";
import { IconX } from "../../components/icons";
import { formatDateTime } from "../../utils/dateFormat";
import {
  addPreApprovedDevice,
  deletePreApprovedDevice,
  getPreApprovedDevices,
  importPreApprovedCsv,
  importPreApprovedRows,
} from "./preApprovedService";

const SAMPLE_CSV = "device_name,serial_number,imei\nCourier Phone 01,R58M12ABCDE,356938035643809\nReception Camon 20,CAMON20X1234,\n";
const MAX_FILE_BYTES = 1024 * 1024;
const NAME_EXISTS = "This name already exists";
const nameKey = (v) => String(v || "").trim().replace(/\s+/g, " ").toLowerCase();

// Reads the first sheet of an .xlsx / .xls file into rows of cell values.
// The spreadsheet library is loaded only when an Excel file is chosen.
async function readExcelRows(file) {
  const XLSX = await import("@e965/xlsx");
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" });
  // Numbers (e.g. an IMEI typed as a number) are sent as plain digits, never 3.5E+14.
  return rows.map((row) => row.map((cell) => (typeof cell === "number" && Number.isInteger(cell) ? cell.toFixed(0) : String(cell ?? ""))));
}

function downloadSampleCsv() {
  const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "pre-approved-devices-sample.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function PreApprovedDevicesModal({ token, onClose, showToast }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ device_name: "", serial_number: "", imei: "" });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef(null);
  const changed = useRef(false);

  function load() {
    return getPreApprovedDevices(token)
      .then((data) => { setDevices(data); setError(""); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function set(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFormError("");
  }

  async function handleAdd(e) {
    e.preventDefault();
    const name = form.device_name.trim();
    const serial = form.serial_number.trim();
    const imei = form.imei.trim();
    if (!name) { setFormError("Device Name is required"); return; }
    if (devices.some((d) => nameKey(d.device_name) === nameKey(name))) { setFormError(NAME_EXISTS); return; }
    if (!serial) { setFormError("Serial Number is required"); return; }
    if (imei && !/^\d{15}$/.test(imei)) { setFormError("IMEI must be 15 digits (or leave it empty)"); return; }
    setSaving(true);
    try {
      const data = await addPreApprovedDevice(token, { device_name: name, serial_number: serial, imei });
      changed.current = true;
      setForm({ device_name: "", serial_number: "", imei: "" });
      showToast && showToast(data.message);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleCsvFile(file) {
    if (!file) return;
    const isExcel = /\.(xlsx|xls)$/i.test(file.name);
    if (!isExcel && !/\.csv$/i.test(file.name)) { setImportResult({ error: "Please choose a .csv, .xlsx or .xls file" }); return; }
    if (file.size > MAX_FILE_BYTES) { setImportResult({ error: "File is too large (max 1 MB)" }); return; }
    if (isExcel) {
      setImporting(true);
      setImportResult(null);
      try {
        const rows = await readExcelRows(file);
        const data = await importPreApprovedRows(token, rows);
        if (data.imported > 0) changed.current = true;
        setImportResult({ ...data, fileName: file.name });
        load();
      } catch (err) {
        setImportResult({ error: err.message || "Could not read the Excel file", fileName: file.name });
      } finally {
        setImporting(false);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      setImporting(true);
      setImportResult(null);
      try {
        const data = await importPreApprovedCsv(token, String(reader.result || ""));
        if (data.imported > 0) changed.current = true;
        setImportResult({ ...data, fileName: file.name });
        load();
      } catch (err) {
        setImportResult({ error: err.message, fileName: file.name });
      } finally {
        setImporting(false);
      }
    };
    reader.onerror = () => setImportResult({ error: "Could not read the file" });
    reader.readAsText(file);
  }

  async function handleDelete(d) {
    const extra = d.status === "enrolled"
      ? "\n\nThe phone already enrolled with it stays enrolled; only the pre-approval record is removed."
      : d.pending_qr_count > 0
        ? `\n\n${d.pending_qr_count} unused QR code(s) generated for it will stop working.`
        : "";
    if (!window.confirm(`Delete pre-approved device "${d.device_name}"?${extra}`)) return;
    try {
      const data = await deletePreApprovedDevice(token, d.id);
      changed.current = true;
      showToast && showToast(data.message);
      load();
    } catch (err) {
      showToast ? showToast(err.message, true) : setError(err.message);
    }
  }

  const term = search.trim().toLowerCase();
  const visible = term
    ? devices.filter((d) => [d.device_name, d.serial_number, d.imei].some((v) => (v || "").toLowerCase().includes(term)))
    : devices;
  const availableCount = devices.filter((d) => d.status === "available").length;

  return (
    <div className="modal-overlay" onClick={() => onClose(changed.current)}>
      <div
        className="modal-card"
        style={{ width: "820px", maxWidth: "100%", maxHeight: "calc(100vh - 3rem)", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="modal-close" aria-label="Close dialog" title="Close" onClick={() => onClose(changed.current)}><IconX size={16} /></button>
        <h3 style={{ marginTop: 0 }}>Pre-Approved Devices</h3>
        <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "0 0 1rem", lineHeight: 1.5 }}>
          Register company-owned phones before enrollment. When you generate a QR code for one of them, only a phone
          whose Serial Number (and IMEI, if you enter one) matches can enroll with it — personal phones are refused.
        </p>

        <form onSubmit={handleAdd} className="modal-form">
          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "0 0 0.3rem", fontWeight: 600 }}>Add a device</p>
          <label>Device Name *</label>
          <input type="text" value={form.device_name} maxLength={100} onChange={(e) => set("device_name", e.target.value)} placeholder='e.g. "Courier Phone 01"' />
          <label>Serial Number *</label>
          <input type="text" value={form.serial_number} maxLength={64} onChange={(e) => set("serial_number", e.target.value)} placeholder="Settings → About phone → Serial number" />
          <label>IMEI (optional)</label>
          <input type="text" inputMode="numeric" value={form.imei} maxLength={15} onChange={(e) => set("imei", e.target.value.replace(/\D/g, ""))} placeholder="15 digits — leave empty to check Serial Number only" />
          {formError && <p className="error-text" style={{ margin: "0.3rem 0 0" }}>{formError}</p>}
          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.8rem" }}>
            <button type="submit" disabled={saving}>{saving ? "Adding..." : "+ Add Device"}</button>
          </div>
        </form>

        <div style={{ borderTop: "1px solid var(--border)", margin: "1.2rem 0 0.8rem", paddingTop: "0.9rem" }}>
          <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "0 0 0.5rem", fontWeight: 600 }}>
            Bulk upload (CSV or Excel .xlsx / .xls) — columns <span className="mono">device_name,serial_number,imei</span> (imei may be empty; Device Name must be unique) ·{" "}
            <a href="#" onClick={(e) => { e.preventDefault(); downloadSampleCsv(); }}>Download sample</a>
          </p>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); handleCsvFile(e.dataTransfer.files[0]); }}
            onClick={() => !importing && fileInput.current && fileInput.current.click()}
            style={{
              border: `2px dashed ${dragOver ? "var(--teal)" : "var(--border)"}`,
              borderRadius: "8px", padding: "1rem", textAlign: "center",
              cursor: importing ? "default" : "pointer", fontSize: "0.82rem", color: "var(--text-muted)",
            }}
          >
            {importing ? "Importing..." : "Drag & drop a .csv, .xlsx or .xls file here, or click to browse"}
            <input ref={fileInput} type="file" accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" style={{ display: "none" }}
              onChange={(e) => { handleCsvFile(e.target.files[0]); e.target.value = ""; }} />
          </div>

          {importResult && importResult.error && (
            <p className="error-text" style={{ marginTop: "0.5rem" }}>{importResult.fileName ? `${importResult.fileName}: ` : ""}{importResult.error}</p>
          )}
          {importResult && !importResult.error && (
            <div style={{ marginTop: "0.6rem" }}>
              <p style={{ fontSize: "0.82rem", margin: "0 0 0.4rem" }}>
                <strong>{importResult.fileName}:</strong> {importResult.message}
              </p>
              {importResult.failed > 0 && (
                <div className="table-scroll" style={{ maxHeight: "220px", overflowY: "auto" }}><table>
                  <thead><tr><th>Line</th><th>Device Name</th><th>Result</th></tr></thead>
                  <tbody>
                    {importResult.results.map((row) => (
                      <tr key={row.line}>
                        <td>{row.line}</td>
                        <td>{row.device_name}</td>
                        <td style={{ color: row.status === "imported" ? "var(--success)" : "var(--danger)", fontSize: "0.78rem" }}>{row.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </div>
          )}
        </div>

        <div style={{ borderTop: "1px solid var(--border)", paddingTop: "0.9rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.6rem" }}>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: 0, fontWeight: 600 }}>
              Registered devices — {devices.length} total, {availableCount} available for QR
            </p>
            <input type="text" placeholder="Search name, serial or IMEI..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: "240px" }} />
          </div>
          {error && <p className="error-text">{error}</p>}
          {loading && <p>Loading...</p>}
          {!loading && devices.length === 0 && <p className="empty-state">No pre-approved devices yet.</p>}
          {!loading && visible.length > 0 && (
            <div className="table-scroll"><table>
              <thead><tr><th>Device Name</th><th>Serial Number</th><th>IMEI</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {visible.map((d) => (
                  <tr key={d.id}>
                    <td>{d.device_name}</td>
                    <td className="mono" style={{ fontSize: "0.75rem" }}>{d.serial_number}</td>
                    <td className="mono" style={{ fontSize: "0.75rem" }}>{d.imei || "—"}</td>
                    <td>
                      <span className={`badge ${d.status === "available" ? "active" : "setup"}`}>{d.status === "available" ? "Available" : "Enrolled"}</span>
                      {d.status === "enrolled" && (
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
                          {d.enrolled_device_model || d.enrolled_device_uid || "Device"}{d.enrolled_at ? ` · ${formatDateTime(d.enrolled_at)}` : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button type="button" className="danger" onClick={() => handleDelete(d)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      </div>
    </div>
  );
}
