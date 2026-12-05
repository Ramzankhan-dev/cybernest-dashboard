// Page router: maps the current page key (see config/navigation.js) to its
// feature view. Super Admins get an organization picker first on several
// pages. To add a page: create features/<name>/, add a nav item in
// config/navigation.js, and add a line here.
import { useEffect, useState } from "react";
import { AlertsView } from "../features/alerts/Alerts";
import { ApplicationsView } from "../features/applications/Applications";
import ChatPage from "../features/chat/ChatPage";
import { AuditLogsOrgCardsView, AuditLogsView } from "../features/audit/AuditLogs";
import { CriticalEventsView } from "../features/audit/CriticalEvents";
import { CommandCenterView } from "../features/commands/Commands";
import { ComplianceView } from "../features/compliance/Compliance";
import { DashboardOverview } from "../features/dashboard/Dashboard";
import { DepartmentsOrgCardsView, DepartmentsView } from "../features/departments/Departments";
import { DevicesDeptCardsView, DevicesOrgCardsView } from "../features/devices/Devices";
import { DevicesStatusView } from "../features/devices/DevicesStatusView";
import { DeviceMapView } from "../features/deviceMap/DeviceMap";
import { EmployeesOrgCardsView, EmployeesView } from "../features/employees/Employees";
import { NotificationCenterView } from "../features/notifications/Notifications";
import { OrganizationView, OrganizationsAdminView } from "../features/organizations/Organizations";
import { PoliciesOrgCardsView, PoliciesPageView } from "../features/policies/Policies";
import { PolicyTemplatesView } from "../features/policyTemplates/PolicyTemplates";
import { ProfileView } from "../features/profile/Profile";
import { ReportsView } from "../features/reports/Reports";
import { SuperAdminReportsView } from "../features/reports/SuperAdminReports";
import { SettingsView } from "../features/settings/Settings";
import { getVisibleNavItems } from "../config/navigation";

export default function AppRoutes({ page: requestedPage, setPage, token, user, devices, policies, loadPolicies, refreshShared, showToast, onUserUpdate }) {
  // A page the user's role may not see (e.g. typed into the URL or left in the
  // browser history from another account) falls back to the Dashboard.
  // The backend enforces the same rules; this just keeps the UI consistent.
  const allowedPages = getVisibleNavItems(user).map((item) => item.key);
  const page = allowedPages.includes(requestedPage) ? requestedPage : "overview";

  // Set by the dashboard's Online / Offline Devices cards: the Devices page then
  // opens directly on the matching device cards. Cleared when leaving Devices.
  const [deviceStatus, setDeviceStatus] = useState(null);
  useEffect(() => { if (page !== "devices") setDeviceStatus(null); }, [page]);
  function openDevicesWithStatus(status) {
    setDeviceStatus(status);
    setPage("devices");
  }

  return (
    <main>
      {page === "overview" && <DashboardOverview token={token} user={user} onNavigate={setPage} onOpenDevicesWithStatus={openDevicesWithStatus} />}
      {page === "org" && (user.is_super_admin ? <OrganizationsAdminView token={token} showToast={showToast} /> : <OrganizationView token={token} />)}
      {page === "templates" && user.is_super_admin && <PolicyTemplatesView token={token} showToast={showToast} />}
      {page === "departments" && (user.is_super_admin
        ? <DepartmentsOrgCardsView token={token} policies={policies} />
        : <DepartmentsView token={token} policies={policies} user={user} />)}
      {page === "employees" && (user.is_super_admin
        ? <EmployeesOrgCardsView token={token} />
        : <EmployeesView token={token} organizationId={user.organization_id} user={user} />)}
      {page === "activity" && (user.is_super_admin
        ? <AuditLogsOrgCardsView token={token} />
        : <AuditLogsView token={token} organizationId={user.organization_id} />)}
      {page === "critical" && user.is_super_admin && <CriticalEventsView token={token} />}
      {page === "commands" && <CommandCenterView token={token} organizationId={user.organization_id} isSuperAdmin={user.is_super_admin} showToast={showToast} />}
      {page === "compliance" && <ComplianceView token={token} organizationId={user.organization_id} isSuperAdmin={user.is_super_admin} showToast={showToast} />}
      {page === "applications" && <ApplicationsView token={token} organizationId={user.organization_id} showToast={showToast} />}
      {page === "alerts" && <AlertsView devices={devices} token={token} organizationId={user.organization_id} onRefreshDevices={refreshShared} />}
      {page === "profile" && <ProfileView token={token} user={user} onUserUpdate={onUserUpdate} />}
      {page === "settings" && <SettingsView token={token} organizationId={user.organization_id} policies={policies} showToast={showToast} />}
      {page === "notifications" && <NotificationCenterView token={token} devices={devices} organizationId={user.organization_id} />}
      {page === "chat" && (user.is_super_admin || user.role === "OrganizationAdmin" || user.role === "DepartmentManager") && <ChatPage user={user} />}
      {page === "reports" && (user.is_super_admin
        ? <SuperAdminReportsView token={token} />
        : <ReportsView devices={devices} policies={policies} token={token} organizationId={user.organization_id} onRefreshShared={refreshShared} isManager={user.role === "DepartmentManager"} />)}

      {page === "devices" && deviceStatus && (
        <DevicesStatusView
          token={token}
          policies={policies}
          user={user}
          status={deviceStatus}
          onChangeStatus={setDeviceStatus}
          onClear={() => setDeviceStatus(null)}
          showToast={showToast}
        />
      )}
      {page === "devices" && !deviceStatus && (user.is_super_admin
        ? <DevicesOrgCardsView token={token} policies={policies} showToast={showToast} user={user} />
        : <DevicesDeptCardsView token={token} policies={policies} organizationId={user.organization_id} showToast={showToast} user={user} />)}
      {page === "devicemap" && (user.is_super_admin || user.role === "OrganizationAdmin" || user.role === "DepartmentManager") && <DeviceMapView token={token} user={user} policies={policies} showToast={showToast} />}
      {page === "policies" && (user.is_super_admin
        ? <PoliciesOrgCardsView token={token} showToast={showToast} onGlobalRefresh={loadPolicies} />
        : <PoliciesPageView token={token} organizationId={user.organization_id} showToast={showToast} onGlobalRefresh={loadPolicies} />)}
    </main>
  );
}
