// Policy Templates (Super Admin): reusable APK bundles that are assigned to
// organizations from Organizations -> Create / Edit.

import { useEffect, useState } from "react";
import { IconX } from "../../components/icons";
import { RefreshButton } from "../../components/common/RefreshButton";
import { formatDate } from "../../utils/dateFormat";
import { PolicyTemplateFormModal, formatSize } from "./PolicyTemplateForm";
import { deletePolicyTemplate, getPolicyTemplates } from "./policyTemplateService";

// Shown instead of deleting when the template is still assigned.
function TemplateInUseModal({ template, organizations, onClose }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" aria-label="Close dialog" title="Close" onClick={onClose}><IconX size={16} /></button>
        <h3 style={{ marginTop: 0 }}>Template is in use</h3>
        <p style={{ fontSize: "0.88rem", lineHeight: 1.5 }}>
          <strong>{template.name}</strong> ({template.code}) is currently assigned to {organizations.length} organization{organizations.length === 1 ? "" : "s"}.
          It cannot be deleted until it is unassigned from {organizations.length === 1 ? "it" : "all of them"}.
        </p>
        <ul style={{ fontSize: "0.85rem", margin: "0 0 0.8rem", paddingLeft: "1.2rem" }}>
          {organizations.map((o) => <li key={o.id}>{o.name}</li>)}
        </ul>
        <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.5 }}>
          Go to Organizations → Edit, set Policy Template to "No Policy Template" (or another template) and save, then delete this template.
        </p>
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem" }}>
          <button type="button" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>
  );
}

function DeleteTemplateModal({ template, onConfirm, onClose }) {
  const [deleting, setDeleting] = useState(false);
  async function handleConfirm() {
    setDeleting(true);
    try { await onConfirm(); } finally { setDeleting(false); }
  }
  return (
    <div className="modal-overlay" onClick={() => !deleting && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" aria-label="Close dialog" title="Close" disabled={deleting} onClick={onClose}><IconX size={16} /></button>
        <h3 style={{ marginTop: 0 }}>Delete "{template.name}"?</h3>
        <p style={{ fontSize: "0.88rem", lineHeight: 1.5 }}>
          The template and its {template.app_count} APK{template.app_count === 1 ? "" : "s"} will be permanently deleted. This cannot be undone.
        </p>
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem" }}>
          <button type="button" className="danger" disabled={deleting} onClick={handleConfirm}>{deleting ? "Deleting..." : "Yes, Delete"}</button>
          <button type="button" className="ghost-dark" disabled={deleting} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

export function PolicyTemplatesView({ token, showToast }) {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [formTemplateId, setFormTemplateId] = useState(undefined); // undefined = closed, null = create
  const [deleting, setDeleting] = useState(null);
  const [inUse, setInUse] = useState(null); // { template, organizations }

  function load() {
    setLoading(true);
    return getPolicyTemplates(token)
      .then((data) => { setTemplates(data); setError(""); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function handleDeleteClick(t) {
    if (t.organization_count > 0) setInUse({ template: t, organizations: t.organizations || [] });
    else setDeleting(t);
  }

  async function handleConfirmDelete() {
    try {
      await deletePolicyTemplate(token, deleting.id);
      showToast && showToast("Policy template deleted");
      setDeleting(null);
      load();
    } catch (err) {
      setDeleting(null);
      if (err.status === 409 && err.data && err.data.organizations) {
        // Assigned since the list was loaded.
        setInUse({ template: deleting, organizations: err.data.organizations });
        load();
      } else if (showToast) {
        showToast(err.message, true);
      } else {
        setError(err.message);
      }
    }
  }

  const term = search.trim().toLowerCase();
  const visible = term
    ? templates.filter((t) => [t.name, t.code, t.industry].some((v) => (v || "").toLowerCase().includes(term)))
    : templates;

  return (
    <section>
      <div className="dash-header-row">
        <h2 style={{ border: "none", margin: 0 }}>Policy Templates</h2>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <RefreshButton onRefresh={load} />
          <button onClick={() => setFormTemplateId(null)}>+ Create Template</button>
        </div>
      </div>

      <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", margin: "0 0 1rem" }}>
        A template is a bundle of APKs. Assign it to an organization from Organizations → Create / Edit: its apps become
        that organization's Locked applications, are installed on all of its devices, and are installed first on every newly enrolled device.
      </p>

      <div className="policy-form" style={{ marginBottom: "1rem" }}>
        <input type="text" placeholder="Search by name, code or industry..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {error && <p className="error-text">{error}</p>}
      {loading && <p>Loading...</p>}
      {!loading && templates.length === 0 && <p className="empty-state">No policy templates yet — click "+ Create Template".</p>}
      {!loading && templates.length > 0 && visible.length === 0 && <p className="empty-state">No templates match your search.</p>}

      {!loading && visible.length > 0 && (
        <div className="report-grid">
          {visible.map((t) => (
            <div key={t.id} className="report-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <h4 style={{ margin: 0 }}>{t.name}</h4>
                <span className={`badge ${t.organization_count > 0 ? "active" : "setup"}`}>
                  {t.organization_count > 0 ? "In use" : "Unassigned"}
                </span>
              </div>
              <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", margin: "0.3rem 0 0.4rem" }}>
                <span className="mono">{t.code}</span>{t.industry ? ` · ${t.industry}` : ""}
              </p>
              {t.description && (
                <p style={{ fontSize: "0.78rem", margin: "0 0 0.6rem", lineHeight: 1.4 }}>{t.description}</p>
              )}
              <div className="table-scroll"><table style={{ marginBottom: "0.8rem" }}>
                <tbody>
                  <tr><td>APKs</td><td style={{ textAlign: "right" }}>{t.app_count}{t.app_count > 0 ? ` · ${formatSize(t.total_size_bytes)}` : ""}</td></tr>
                  <tr>
                    <td>Organizations</td>
                    <td style={{ textAlign: "right" }} title={(t.organizations || []).map((o) => o.name).join(", ")}>
                      {t.organization_count}
                    </td>
                  </tr>
                  <tr><td>Updated</td><td style={{ textAlign: "right" }}>{formatDate(t.updated_at || t.created_at)}</td></tr>
                </tbody>
              </table></div>
              <div className="actions">
                <button onClick={() => setFormTemplateId(t.id)}>Edit</button>
                <button className="danger" onClick={() => handleDeleteClick(t)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {formTemplateId !== undefined && (
        <PolicyTemplateFormModal
          token={token}
          templateId={formTemplateId}
          onClose={() => { setFormTemplateId(undefined); load(); }}
          onSaved={(message) => { setFormTemplateId(undefined); if (showToast) showToast(message); load(); }}
        />
      )}

      {deleting && <DeleteTemplateModal template={deleting} onConfirm={handleConfirmDelete} onClose={() => setDeleting(null)} />}
      {inUse && <TemplateInUseModal template={inUse.template} organizations={inUse.organizations} onClose={() => setInUse(null)} />}
    </section>
  );
}
