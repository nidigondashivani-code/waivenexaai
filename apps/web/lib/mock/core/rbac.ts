/**
 * System roles and permissions: a copy of services/authentication-service/src/common/rbac/rbac.ts,
 * so the mock API grants exactly what the real one does.
 */
import type { SystemRole } from "@/foundation/shared/types";

export interface PermissionDefinition {
  key: string;
  /** Matrix row group, e.g. "Users" */
  module: string;
  name: string;
  description: string;
}

const def = (key: string, module: string, name: string, description: string): PermissionDefinition => ({
  key,
  module,
  name,
  description,
});

/** Every system permission, grouped by module (order = display order). */
export const PERMISSION_CATALOG = [
  // Organization & workspaces
  def('org:read', 'Organization', 'View organization', 'See the company profile, branding, hours and locations.'),
  def('org:update', 'Organization', 'Edit organization', 'Change the profile, branding, business hours, holidays and locations.'),
  def('org:delete', 'Organization', 'Delete organization', 'Permanently delete the organization and all of its data.'),
  def('workspace:read', 'Workspaces', 'View workspaces', 'See workspaces and their members.'),
  def('workspace:create', 'Workspaces', 'Create workspaces', 'Create new workspaces.'),
  def('workspace:update', 'Workspaces', 'Edit workspaces', 'Rename, archive and configure workspaces and manage their members.'),
  def('workspace:delete', 'Workspaces', 'Delete workspaces', 'Permanently delete workspaces.'),
  // People
  def('member:read', 'Users', 'View users', 'See the member directory and profiles.'),
  def('member:invite', 'Users', 'Invite users', 'Create users and send invitations.'),
  def('member:update', 'Users', 'Edit users', 'Edit profiles, departments and teams; deactivate and reactivate users.'),
  def('member:update-role', 'Users', 'Change roles', 'Change base roles and assign custom roles and permissions.'),
  def('member:remove', 'Users', 'Remove users', 'Remove users from the organization.'),
  def('member:export', 'Users', 'Export users', 'Download the member directory as CSV.'),
  def('member:import', 'Users', 'Import users', 'Bulk-invite users from CSV.'),
  def('department:read', 'Departments', 'View departments', 'See departments, heads and members.'),
  def('department:create', 'Departments', 'Create departments', 'Create departments.'),
  def('department:update', 'Departments', 'Edit departments', 'Rename departments, set heads and move members.'),
  def('department:delete', 'Departments', 'Delete departments', 'Delete departments.'),
  def('team:read', 'Teams', 'View teams', 'See teams, managers and members.'),
  def('team:create', 'Teams', 'Create teams', 'Create teams.'),
  def('team:update', 'Teams', 'Edit teams', 'Rename teams, assign managers and members.'),
  def('team:delete', 'Teams', 'Delete teams', 'Delete teams.'),
  def('role:read', 'Roles & permissions', 'View roles', 'See roles and the permission matrix.'),
  def('role:create', 'Roles & permissions', 'Create roles', 'Create custom roles and custom permissions.'),
  def('role:update', 'Roles & permissions', 'Edit roles', 'Change the permissions of custom roles.'),
  def('role:delete', 'Roles & permissions', 'Delete roles', 'Delete custom roles and custom permissions.'),
  // Developer platform
  def('apikey:read', 'API keys', 'View API keys', 'See API keys and their usage.'),
  def('apikey:create', 'API keys', 'Create API keys', 'Generate and regenerate API keys.'),
  def('apikey:update', 'API keys', 'Edit API keys', 'Rename keys and change scopes or expiry.'),
  def('apikey:delete', 'API keys', 'Revoke API keys', 'Deactivate and delete API keys.'),
  def('webhook:read', 'Webhooks', 'View webhooks', 'See endpoints and delivery logs.'),
  def('webhook:create', 'Webhooks', 'Create webhooks', 'Add webhook endpoints.'),
  def('webhook:update', 'Webhooks', 'Edit webhooks', 'Change endpoints, rotate secrets, retry and test deliveries.'),
  def('webhook:delete', 'Webhooks', 'Delete webhooks', 'Delete webhook endpoints.'),
  def('integration:read', 'Integrations', 'View integrations', 'See connected apps and their status.'),
  def('integration:manage', 'Integrations', 'Manage integrations', 'Connect, reconnect and disconnect apps.'),
  def('developer:access', 'Developer', 'Developer access', 'Use developer tools: API docs, OAuth apps, access tokens and logs.'),
  // Communication & records
  def('notification:read', 'Notifications', 'Receive notifications', 'Use the notification center and personal preferences.'),
  def('notification:manage', 'Notifications', 'Manage notifications', 'Send announcements and configure organization channels.'),
  def('activity:read', 'Activity logs', 'View activity', 'See logins, user actions and organization changes.'),
  def('activity:export', 'Activity logs', 'Export activity', 'Download activity logs.'),
  def('audit:read', 'Audit logs', 'View audit logs', 'See every recorded data change with old and new values.'),
  def('audit:export', 'Audit logs', 'Export audit logs', 'Download audit logs.'),
  def('storage:read', 'Storage', 'View files', 'Browse and download files.'),
  def('storage:create', 'Storage', 'Upload files', 'Upload documents, images, voice and video files.'),
  def('storage:delete', 'Storage', 'Delete files', 'Delete files.'),
  // Commercial & security
  def('billing:read', 'Billing', 'View billing', 'See the plan, usage, invoices and payments.'),
  def('billing:manage', 'Billing', 'Manage billing', 'Change plan, payment methods, coupons and billing details.'),
  def('security:read', 'Security', 'View security', 'See security policies, sessions and login history.'),
  def('security:manage', 'Security', 'Manage security', 'Change 2FA, password, IP, domain and SSO policies.'),
  def('settings:read', 'Settings', 'View settings', 'See organization, workspace and AI settings.'),
  def('settings:update', 'Settings', 'Edit settings', 'Change organization, workspace and AI default settings.'),
  // Capabilities consumed by business modules
  def('ai:access', 'AI', 'AI access', 'Use AI employees, agents and AI features in every module.'),
  def('analytics:read', 'Analytics', 'View analytics', 'See dashboards and reports.'),
  // Voice Platform
  def('knowledge:read', 'Knowledge Platform', 'Read knowledge', 'Read and retrieve accessible organizational knowledge.'),
  def('knowledge:manage', 'Knowledge Platform', 'Manage knowledge', 'Manage knowledge sources, processing and configuration.'),
  def('knowledge:analytics', 'Knowledge Platform', 'Read knowledge analytics', 'See organization-wide usage and search queries.'),
  def('voice:read', 'Voice Platform', 'View Voice Platform', 'See voice providers, voices, profiles, agents, calls, conversations and analytics.'),
  def('voice:create', 'Voice Platform', 'Build with voice', 'Create and edit voice profiles, agents, presets, workflows and test calls.'),
  def('voice:delete', 'Voice Platform', 'Delete voice resources', 'Delete voice profiles, agents, presets, workflows and recordings.'),
  def('voice:publish', 'Voice Platform', 'Publish voice agents', 'Publish, pause and deploy voice agents to channels.'),
  def('voice:clone', 'Voice Platform', 'Clone voices', 'Create, share and delete cloned voices.'),
  def('voice:manage', 'Voice Platform', 'Manage voice platform', 'Register providers, manage provider API keys and change voice settings and policies.'),
] satisfies readonly PermissionDefinition[];



export const PERMISSIONS: string[] = PERMISSION_CATALOG.map((p) => p.key);
export const PERMISSION_ACTIONS = ["read", "create", "update", "delete", "export", "import", "manage"] as const;
export const isSystemPermission = (key: string) => PERMISSIONS.includes(key);

export const ROLE_RANK: Record<SystemRole, number> = { OWNER: 50, ADMIN: 40, MANAGER: 30, MEMBER: 20, VIEWER: 10 };
export const ROLE_ORDER: SystemRole[] = ["OWNER", "ADMIN", "MANAGER", "MEMBER", "VIEWER"];
export const ROLE_INFO: Record<SystemRole, { name: string; description: string }> = {
  OWNER: { name: "Owner", description: "Full control, including billing and deleting the organization." },
  ADMIN: { name: "Organization Admin", description: "Manages people, security, integrations and developer settings." },
  MANAGER: { name: "Manager", description: "Runs departments and teams, invites people and sees activity." },
  MEMBER: { name: "Employee", description: "Uses the platform and AI modules day to day." },
  VIEWER: { name: "Viewer", description: "Read-only access to organization data." },
};

const VIEWER = ["org:read", "workspace:read", "member:read", "department:read", "team:read", "role:read", "notification:read", "storage:read", "settings:read", "analytics:read", "voice:read", "knowledge:read"];
const MEMBER = [...VIEWER, "storage:create", "integration:read", "ai:access", "voice:create"];
const MANAGER = [...MEMBER, "member:invite", "member:update", "member:export", "department:update", "team:create", "team:update", "activity:read", "storage:delete", "webhook:read", "apikey:read", "billing:read", "voice:delete", "voice:publish", "voice:clone"];
const ADMIN = PERMISSIONS.filter((p) => p !== "org:delete" && p !== "billing:manage");

/** Base permissions of each system role. Organizations may edit these via the permission matrix (stored per organization). */
export const DEFAULT_ROLE_PERMISSIONS: Record<SystemRole, string[]> = {
  OWNER: [...PERMISSIONS],
  ADMIN,
  MANAGER,
  MEMBER,
  VIEWER,
};
