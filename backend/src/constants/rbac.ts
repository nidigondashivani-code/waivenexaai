import { MembershipRole } from '#app/prisma/generated/prisma/enums.js';

/**
 * Foundation RBAC — the single source of truth for system roles and system permissions.
 *
 * Every module (Foundation and business modules alike) authorises with these keys:
 *   requirePermissions('member:invite')      on a route
 *   req.membership.permissions.has('ai:use') inside a service
 *
 * Organizations extend this with custom permissions and custom roles (tables `permissions`, `roles`),
 * and per-user overrides (`user_permissions`). The effective set is computed by PermissionResolver.
 */

export { MembershipRole };
export type Role = (typeof MembershipRole)[keyof typeof MembershipRole];

/** Higher number = more privileged. OWNER > ADMIN > MEMBER. */
export const ROLE_RANK: Record<Role, number> = {
  OWNER: 50,
  ADMIN: 40,
  MEMBER: 20,
};

export const ROLE_LABELS: Record<Role, { name: string; description: string }> = {
  OWNER: { name: 'Organization Owner', description: 'Full control, including billing and deleting the organization.' },
  ADMIN: { name: 'Organization Admin', description: 'Manages people, security, integrations and developer settings.' },
  MEMBER: { name: 'Employee', description: 'Builds, tests and publishes AI agents, voices and knowledge for their department.' },
};

/** Matrix columns. Permissions not matching one of these (e.g. `developer:access`) show as "Special". */
export const PERMISSION_ACTIONS = ['read', 'create', 'update', 'delete', 'export', 'import', 'manage'] as const;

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
  def('analytics:read', 'Analytics', 'View analytics', 'See dashboards and reports, and your own analytics.'),
  def('analytics:organization', 'Analytics', 'View organization analytics', 'See organization-wide analytics and how each employee is doing.'),
  def('credits:read', 'Credits', 'View credits', 'See the credit wallet, every credit transaction and usage across the organization.'),
  // CRM
  def('lead:read', 'Leads', 'View leads', 'See leads: your own, or every lead with "Assign leads".'),
  def('lead:create', 'Leads', 'Create leads', 'Add leads.'),
  def('lead:update', 'Leads', 'Edit leads', 'Change lead details and status, add notes and close leads.'),
  def('lead:assign', 'Leads', 'Assign leads', 'Assign leads to employees and work with every lead in the organization.'),
  def('lead:delete', 'Leads', 'Delete leads', 'Delete leads and their history.'),
  def('task:read', 'Tasks', 'View tasks', 'See tasks: your own, or every task with "Create tasks".'),
  def('task:create', 'Tasks', 'Create tasks', 'Create and assign tasks and work with every task in the organization.'),
  def('task:update', 'Tasks', 'Update tasks', 'Change tasks: employees change the status of their own.'),
  def('task:delete', 'Tasks', 'Delete tasks', 'Delete tasks.'),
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
] as const satisfies readonly PermissionDefinition[];

export type Permission = (typeof PERMISSION_CATALOG)[number]['key'];
export const PERMISSIONS: readonly Permission[] = PERMISSION_CATALOG.map((p) => p.key);
const SYSTEM_PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSIONS);

export const isSystemPermission = (key: string): key is Permission => SYSTEM_PERMISSION_SET.has(key);

/** "<resource>:<action>" with lower-case letters, digits and dashes. */
export const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

const MEMBER_READ: Permission[] = [
  'org:read',
  'workspace:read',
  'member:read',
  'department:read',
  'team:read',
  'role:read',
  'notification:read',
  'storage:read',
  'settings:read',
  'analytics:read',
  'voice:read',
  'knowledge:read',
];
/**
 * Employees build and run AI agents without approval. These permissions say what kind of thing they
 * may do; *which* agents, voices and knowledge they may do it to is decided by their sector
 * (utils/sector-scope.ts).
 */
const MEMBER: Permission[] = [
  ...MEMBER_READ, 'storage:create', 'integration:read', 'ai:access',
  'voice:create', 'voice:delete', 'voice:publish', 'voice:clone', 'knowledge:manage',
  // CRM: employees work their own leads and tasks; assigning work stays with the owner.
  'lead:read', 'lead:create', 'lead:update', 'task:read', 'task:update',
];
/** Legacy access excludes owner-only membership operations. */
const ADMIN: Permission[] = PERMISSIONS.filter((p) => p !== 'org:delete' && p !== 'billing:manage' && p !== 'member:invite' && p !== 'member:import');
const OWNER: Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER),
  ADMIN: new Set(ADMIN),
  MEMBER: new Set(MEMBER),
};

/** Roles an owner can hand out. */
export const SYSTEM_ROLES: readonly Role[] = ['OWNER', 'MEMBER'];

/** True when `actual` is at least as privileged as `required`. */
export function roleSatisfies(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

/** Base-role check only. Middleware uses the effective set on `req.membership.permissions`. */
export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));
}

/**
 * Built-in custom role, added to organizations by `npm run db:seed`. Assign it on top of a base role:
 * builds agents, voices and knowledge, and uses the developer tools, without managing people or billing.
 */
export const AI_DEVELOPER_ROLE = {
  key: 'ai-developer',
  name: 'AI Developer',
  description: 'Builds and publishes AI agents, voices and knowledge, and uses the developer tools.',
  color: '#7C3AED',
  permissions: [
    'ai:access', 'analytics:read', 'developer:access', 'apikey:read', 'webhook:read', 'integration:read',
    'knowledge:read', 'knowledge:manage', 'voice:read', 'voice:create', 'voice:delete', 'voice:publish', 'voice:clone',
  ] satisfies Permission[],
} as const;

export interface PermissionOverrides {
  /** Permission keys granted by custom roles */
  rolePermissions?: Iterable<string>;
  allow?: Iterable<string>;
  deny?: Iterable<string>;
}

/**
 * Effective permissions = base role ∪ custom roles ∪ ALLOW overrides − DENY overrides.
 * OWNER can never lose a permission (prevents locking the organization out of itself).
 */
export function computeEffectivePermissions(role: Role, overrides: PermissionOverrides = {}): Set<string> {
  const set = new Set<string>(ROLE_PERMISSIONS[role]);
  for (const p of overrides.rolePermissions ?? []) set.add(p);
  for (const p of overrides.allow ?? []) set.add(p);
  if (role !== 'OWNER') {
    for (const p of overrides.deny ?? []) set.delete(p);
    set.delete('member:invite');
    set.delete('member:import');
  }
  return set;
}
