// Modal: create / edit a Policy Template (Super Admin).
// General info + a multi-APK uploader. APKs are uploaded one at a time on Save
// (same upload + server-side manifest parsing as the Applications tab), so the
// package name, version and size shown for each APK are read from the file.

import { useEffect, useRef, useState } from "react";
import { IconX } from "../../components/icons";
import {
  createPolicyTemplate,
  getPolicyTemplate,
  removeTemplateApp,
  updatePolicyTemplate,
  uploadTemplateApk,
} from "./policyTemplateService";

const INDUSTRIES = ["Education", "Logistics", "Healthcare", "Retail", "Finance", "Manufacturing", "Hospitality", "Government", "Field Services"];

export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

let pendingKey = 0;

export function PolicyTemplateFormModal({ token, templateId, onClose, onSaved }) {
  const [currentId, setCurrentId] = useState(templateId || null);
  const [form, setForm] = useState({ name: "", code: "", industry: "", description: "" });
  const [apps, setApps] = useState([]); // already stored in the template
  const [removedIds, setRemovedIds] = useState(new Set());
  const [pending, setPending] = useState([]); // { key, file, progress, error, uploading }
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(!!templateId);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef(null);

  function loadDetail(id) {
    return getPolicyTemplate(token, id).then((t) => {
      setForm({ name: t.name || "", code: t.code || "", industry: t.industry || "", description: t.description || "" });
      setApps(t.apps || []);
      setOrganizations(t.organizations || []);
    });
  }

  useEffect(() => {
    if (!templateId) return;
    loadDetail(templateId).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, [templateId]);

  function set(field, value) { setForm((prev) => ({ ...prev, [field]: value })); }

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    const rejected = files.filter((f) => !/\.apk$/i.test(f.name));
    const accepted = files.filter((f) => /\.apk$/i.test(f.name));
    setPending((prev) => {
      const next = [...prev];
      accepted.forEach((file) => {
        if (!next.some((p) => p.file.name === file.name && p.file.size === file.size)) {
          next.push({ key: ++pendingKey, file, progress: 0, error: "", uploading: false });
        }
      });
      return next;
    });
    setError(rejected.length ? `Skipped ${rejected.map((f) => f.name).join(", ")} — only .apk files can be added` : "");
  }

  function toggleRemove(appId) {
    setRemovedIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId); else next.add(appId);
      return next;
    });
  }

  function updatePending(key, patch) {
    setPending((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || form.name.trim().length < 3) { setError("Template name is required (at least 3 characters)"); return; }
    if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(form.code.trim().toUpperCase())) {
      setError("Template code must be 2-40 characters: A-Z, 0-9, '-' or '_' (e.g. EDU-01)");
      return;
    }
    if (removedIds.size > 0 && organizations.length > 0) {
      const names = apps.filter((a) => removedIds.has(a.id)).map((a) => a.app_name).join(", ");
      const ok = window.confirm(
        `Remove ${names} from this template?\n\nThis template is assigned to ${organizations.length} organization(s). ` +
        "The app(s) will be removed from those organizations and uninstalled from all of their devices."
      );
      if (!ok) return;
    }

    setSaving(true);
    setError("");
    const messages = [];
    let failed = false;
    try {
      const fields = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        industry: form.industry.trim(),
        description: form.description.trim(),
      };
      let id = currentId;
      if (id) {
        await updatePolicyTemplate(token, id, fields);
      } else {
        const created = await createPolicyTemplate(token, fields);
        id = created.template.id;
        setCurrentId(id); // a retry after a failed upload edits this template instead of creating another
      }

      for (const appId of removedIds) {
        const r = await removeTemplateApp(token, id, appId);
        messages.push(r.message);
      }
      setRemovedIds(new Set());

      for (const item of pending) {
        updatePending(item.key, { uploading: true, error: "", progress: 0 });
        try {
          const r = await uploadTemplateApk(token, id, item.file, (p) => updatePending(item.key, { progress: p }));
          messages.push(r.message);
          setPending((prev) => prev.filter((p) => p.key !== item.key));
        } catch (err) {
          failed = true;
          updatePending(item.key, { uploading: false, error: err.message });
        }
      }

      if (failed) {
        await loadDetail(id).catch(() => {});
        setError("Some APKs could not be added — fix or remove them and click Save again.");
      } else {
        onSaved(messages.length ? messages.join(" · ") : "Policy template saved");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const keptApps = apps.filter((a) => !removedIds.has(a.id));

  return (
    <div className="modal-overlay" onClick={() => !saving && onClose(!!currentId && currentId !== templateId)}>
      <div
        className="modal-card"
        style={{ width: "660px", maxWidth: "100%", maxHeight: "calc(100vh - 3rem)", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="modal-close" aria-label="Close dialog" title="Close" disabled={saving} onClick={() => onClose(!!currentId && currentId !== templateId)}><IconX size={16} /></button>
        <h3 style={{ marginTop: 0 }}>{templateId ? "Edit Policy Template" : "Create Policy Template"}</h3>

        {loading ? <p>Loading...</p> : (
          <form onSubmit={handleSubmit} className="modal-form">
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "0 0 0.3rem", fontWeight: 600 }}>General Info</p>

            <label>Template Name *</label>
            <input type="text" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Education Tablets" required />

            <label>Template Code * (e.g. EDU-01, LOGISTICS-PRO)</label>
            <input type="text" value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="EDU-01" required />

            <label>Industry / Category</label>
            <input type="text" list="policy-template-industries" value={form.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. Education" />
            <datalist id="policy-template-industries">
              {INDUSTRIES.map((i) => <option key={i} value={i} />)}
            </datalist>

            <label>Description / Notes</label>
            <textarea rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="What this template is for" />

            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", margin: "1rem 0 0.3rem", fontWeight: 600 }}>
              Applications (installed as Locked on every device of the assigned organizations)
            </p>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
              onClick={() => !saving && fileInput.current && fileInput.current.click()}
              style={{
                border: `2px dashed ${dragOver ? "var(--teal)" : "var(--border)"}`,
                borderRadius: "8px", padding: "1.2rem", textAlign: "center",
                cursor: saving ? "default" : "pointer", marginBottom: "0.9rem", fontSize: "0.82rem",
                color: "var(--text-muted)",
              }}
            >
              Drag & drop one or more .apk files here, or click to browse
              <input
                ref={fileInput}
                type="file"
                accept=".apk"
                multiple
                style={{ display: "none" }}
                onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
              />
            </div>

            {keptApps.length === 0 && pending.length === 0 && (
              <p className="empty-state" style={{ margin: "0 0 0.8rem" }}>No APKs in this template yet.</p>
            )}

            {(apps.length > 0 || pending.length > 0) && (
              <div className="table-scroll"><table style={{ marginBottom: "0.8rem" }}>
                <thead>
                  <tr><th>App</th><th>Package</th><th>Version</th><th>Size</th><th></th></tr>
                </thead>
                <tbody>
                  {apps.map((a) => {
                    const removing = removedIds.has(a.id);
                    return (
                      <tr key={`app-${a.id}`} style={removing ? { opacity: 0.45, textDecoration: "line-through" } : undefined}>
                        <td>{a.app_name}</td>
                        <td className="mono" style={{ fontSize: "0.72rem" }}>{a.package_name}</td>
                        <td>{a.version_name || "—"}{a.version_code && a.version_code !== a.version_name ? ` (${a.version_code})` : ""}</td>
                        <td>{formatSize(a.file_size_bytes)}</td>
                        <td style={{ textAlign: "right" }}>
                          <button type="button" className={removing ? "ghost-dark" : "danger"} disabled={saving} onClick={() => toggleRemove(a.id)}>
                            {removing ? "Undo" : "Remove"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {pending.map((p) => (
                    <tr key={`pending-${p.key}`}>
                      <td>{p.file.name.replace(/\.apk$/i, "")}</td>
                      <td colSpan={2} style={{ fontSize: "0.72rem", color: p.error ? "var(--danger)" : "var(--text-muted)" }}>
                        {p.error
                          ? p.error
                          : p.uploading
                            ? (p.progress < 100 ? `Uploading… ${p.progress}%` : "Reading APK manifest…")
                            : "New — package & version are read from the APK on Save"}
                      </td>
                      <td>{formatSize(p.file.size)}</td>
                      <td style={{ textAlign: "right" }}>
                        <button type="button" className="danger" disabled={saving} onClick={() => setPending((prev) => prev.filter((x) => x.key !== p.key))}>Remove</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}

            {organizations.length > 0 && (
              <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", margin: "0 0 0.5rem" }}>
                Assigned to {organizations.map((o) => o.name).join(", ")}. Added APKs are installed and removed APKs are
                uninstalled on all of their enrolled devices as soon as you save.
              </p>
            )}

            {error && <p className="error-text">{error}</p>}

            <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem" }}>
              <button type="submit" disabled={saving}>{saving ? "Saving..." : templateId ? "Save" : "Create Template"}</button>
              <button type="button" className="ghost-dark" disabled={saving} onClick={() => onClose(!!currentId && currentId !== templateId)}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
