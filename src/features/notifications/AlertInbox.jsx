// Alert Inbox — full notification history for Organization Admins and
// Super Admins, with priority filters, read/unread actions and pagination.
//
// The bell dropdown shows the newest alerts for quick access; this page is
// the persistent history. Both read from the same backend table and share
// AdminAlertsContext actions so the badge stays in sync.

import { useCallback, useEffect, useState } from "react";
import { RefreshButton } from "../../components/common/RefreshButton";
import { IconCheck, IconTrash, IconInbox } from "../../components/icons";
import { getAlerts } from "./alertService";
import { useAdminAlerts } from "./AdminAlertsContext";
import { PRIORITY_FILTERS, priorityClass, eventLabel } from "./alertUi";
import { formatDateTime } from "../../utils/dateFormat";
import { NotificationPreferences } from "./NotificationPreferences";

const PAGE_SIZE = 20;

export function AdminAlertInboxView({ token, user }) {
  const alerts = useAdminAlerts();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    const params = { page, limit: PAGE_SIZE };
    if (filter === "Unread") params.status = "unread";
    else if (filter !== "All") params.priority = filter;
    return getAlerts(token, params)
      .then((data) => {
        setItems(data.notifications || []);
        setTotal(data.total || 0);
        setError("");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token, page, filter]);

  useEffect(() => { load(); }, [load]);

  async function handleMarkRead(n) {
    if (n.is_read) return;
    setActing(n.id);
    try {
      await alerts.markRead(n.id);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
    } finally {
      setActing(null);
    }
  }

  async function handleDelete(n) {
    setActing(n.id);
    try {
      await alerts.remove(n.id);
      setItems((prev) => prev.filter((x) => x.id !== n.id));
      setTotal((t) => Math.max(0, t - 1));
    } finally {
      setActing(null);
    }
  }

  async function handleMarkAll() {
    await alerts.markAllRead();
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section>
      <div className="dash-header-row">
        <h2 style={{ border: "none", margin: 0 }}>Alert Inbox</h2>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {alerts.unreadCount > 0 && (
            <button type="button" className="ghost-dark" onClick={handleMarkAll} disabled={acting !== null}>
              <IconCheck size={14} /> Mark all as read
            </button>
          )}
          <RefreshButton onRefresh={() => { load(); alerts.refresh(); }} />
        </div>
      </div>

      <p className="pref-intro" style={{ marginTop: "-0.4rem" }}>
        Security, device and support notifications for {user.is_super_admin ? "the platform" : "your organization"}.
        {alerts.unreadCount > 0 && <> <strong>{alerts.unreadCount}</strong> unread.</>}
      </p>

      <details className="inbox-settings">
        <summary>Notification settings</summary>
        <NotificationPreferences />
      </details>

      <div className="notif-filters inbox-filters" role="tablist" aria-label="Filter notifications">
        {PRIORITY_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            className={`notif-filter ${filter === f ? "active" : ""}`}
            onClick={() => { setFilter(f); setPage(1); }}
          >
            {f}
          </button>
        ))}
      </div>

      {error && <p className="error-text">{error}</p>}
      {loading && <p>Loading...</p>}
      {!loading && items.length === 0 && (
        <div className="notif-empty" style={{ padding: "3rem 1rem" }}>
          <IconInbox size={26} />
          <p>No notifications{filter !== "All" ? ` in ${filter}` : ""}.</p>
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="inbox-list">
          {items.map((n) => (
            <div key={n.id} className={`inbox-item prio-${priorityClass(n.priority)} ${n.is_read ? "read" : "unread"}`}>
              <button type="button" className="inbox-item-body" onClick={() => alerts.openAlert(n)}>
                <span className="inbox-item-top">
                  <span className={`notif-prio-badge ${priorityClass(n.priority)}`}>{n.priority}</span>
                  <span className="notif-cat">{eventLabel(n.event_type)}</span>
                  {!n.is_read && <span className="inbox-unread-pill">Unread</span>}
                  <span className="notif-time">{formatDateTime(n.created_at)}</span>
                </span>
                <span className="notif-item-title">{n.title}</span>
                {n.message && <span className="notif-item-msg" style={{ WebkitLineClamp: 3 }}>{n.message}</span>}
              </button>
              <div className="inbox-item-actions">
                {!n.is_read && (
                  <button type="button" className="ghost-dark" disabled={acting === n.id} onClick={() => handleMarkRead(n)}>
                    <IconCheck size={14} /> Mark read
                  </button>
                )}
                <button type="button" className="ghost-dark" onClick={() => alerts.openAlert(n)}>View details</button>
                <button type="button" className="icon-btn danger" disabled={acting === n.id} title="Delete" onClick={() => handleDelete(n)}>
                  <IconTrash size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {total > PAGE_SIZE && (
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem", justifyContent: "center", alignItems: "center" }}>
          <button className="ghost-dark" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>Page {page} of {totalPages}</span>
          <button className="ghost-dark" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
