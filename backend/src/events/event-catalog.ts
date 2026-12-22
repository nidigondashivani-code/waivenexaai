/**
 * Every domain event the Foundation publishes. One `publish()` fans out to:
 *   - the activity log (human-readable timeline, via `describe`)
 *   - webhooks (subscribers pick event types from this list)
 *   - notifications (rules in the notifications module)
 * Business modules register their own events the same way (e.g. "voice.call.completed").
 */
import type { EventData } from './domain-events.service.js';

export type ActivityCategoryName = 'AUTH' | 'USER' | 'ORGANIZATION' | 'API' | 'SYSTEM' | 'SECURITY';

export interface EventDefinition {
  type: string;
  /** Group in the webhook event picker */
  group: string;
  description: string;
  category: ActivityCategoryName;
  /** Activity-log sentence without the actor, e.g. 'invited jane@acme.com as Manager' */
  describe: (data: EventData) => string;
  /** Delivered to webhooks (false for account-level auth events). Default true. */
  webhook?: boolean;
}

const q = (v: unknown) => (v === undefined || v === null || v === '' ? '' : `"${String(v)}"`);

const e = (
  type: string,
  group: string,
  category: ActivityCategoryName,
  description: string,
  describe: EventDefinition['describe'],
  webhook = true,
): EventDefinition => ({ type, group, category, description, describe, webhook });

export const EVENT_CATALOG: readonly EventDefinition[] = [
  // Auth (account-level, not delivered to webhooks)
  e('auth.login', 'Authentication', 'AUTH', 'A user signed in', (d) => `signed in${d.method ? ` with ${d.method}` : ''}`, false),
  e('auth.logout', 'Authentication', 'AUTH', 'A user signed out', () => 'signed out', false),
  e('auth.login_failed', 'Authentication', 'AUTH', 'A sign-in attempt failed', (d) => `failed to sign in (${d.reason ?? 'invalid credentials'})`, false),
  e('auth.password_changed', 'Authentication', 'SECURITY', 'A user changed their password', () => 'changed their password', false),
  e('auth.mfa_enabled', 'Authentication', 'SECURITY', 'Two-factor authentication turned on', () => 'turned on two-factor authentication', false),
  e('auth.mfa_disabled', 'Authentication', 'SECURITY', 'Two-factor authentication turned off', () => 'turned off two-factor authentication', false),
  // Organization & workspaces
  e('organization.updated', 'Organization', 'ORGANIZATION', 'Organization profile or settings changed', (d) => `updated the organization ${d.section ?? 'profile'}`),
  e('organization.location_created', 'Organization', 'ORGANIZATION', 'A location was added', (d) => `added location ${q(d.name)}`),
  e('organization.location_updated', 'Organization', 'ORGANIZATION', 'A location was changed', (d) => `updated location ${q(d.name)}`),
  e('organization.location_deleted', 'Organization', 'ORGANIZATION', 'A location was removed', (d) => `removed location ${q(d.name)}`),
  e('workspace.created', 'Workspaces', 'ORGANIZATION', 'A workspace was created', (d) => `created workspace ${q(d.name)}`),
  e('workspace.updated', 'Workspaces', 'ORGANIZATION', 'A workspace was changed', (d) => `updated workspace ${q(d.name)}`),
  e('workspace.archived', 'Workspaces', 'ORGANIZATION', 'A workspace was archived', (d) => `archived workspace ${q(d.name)}`),
  e('workspace.restored', 'Workspaces', 'ORGANIZATION', 'A workspace was restored', (d) => `restored workspace ${q(d.name)}`),
  e('workspace.deleted', 'Workspaces', 'ORGANIZATION', 'A workspace was deleted', (d) => `deleted workspace ${q(d.name)}`),
  e('workspace.member_added', 'Workspaces', 'ORGANIZATION', 'A member was added to a workspace', (d) => `added ${d.email ?? 'a member'} to workspace ${q(d.workspace)}`),
  e('workspace.member_removed', 'Workspaces', 'ORGANIZATION', 'A member was removed from a workspace', (d) => `removed ${d.email ?? 'a member'} from workspace ${q(d.workspace)}`),
  // Users
  e('user.created', 'Users', 'USER', 'A user was created', (d) => `created user ${d.email}`),
  e('user.invited', 'Users', 'USER', 'A user was invited', (d) => `invited ${d.email}${d.roleName ? ` as ${d.roleName}` : ''}`),
  e('user.invitation_accepted', 'Users', 'USER', 'An invitation was accepted', (d) => `${d.email} accepted their invitation`),
  e('user.invitation_revoked', 'Users', 'USER', 'An invitation was revoked', (d) => `revoked the invitation for ${d.email}`),
  e('user.updated', 'Users', 'USER', 'A user profile was changed', (d) => `updated ${d.email}`),
  e('user.role_changed', 'Users', 'USER', "A user's role or permissions changed", (d) => `changed the role of ${d.email}${d.roleName ? ` to ${d.roleName}` : ''}`),
  e('user.deactivated', 'Users', 'USER', 'A user was deactivated', (d) => `deactivated ${d.email}`),
  e('user.reactivated', 'Users', 'USER', 'A user was reactivated', (d) => `reactivated ${d.email}`),
  e('user.removed', 'Users', 'USER', 'A user was removed', (d) => `removed ${d.email} from the organization`),
  e('user.password_reset_sent', 'Users', 'SECURITY', 'An admin sent a password reset', (d) => `sent a password reset to ${d.email}`),
  // Departments & teams
  e('department.created', 'Departments', 'USER', 'A department was created', (d) => `created department ${q(d.name)}`),
  e('department.updated', 'Departments', 'USER', 'A department was changed', (d) => `updated department ${q(d.name)}`),
  e('department.deleted', 'Departments', 'USER', 'A department was deleted', (d) => `deleted department ${q(d.name)}`),
  e('department.members_changed', 'Departments', 'USER', 'Department membership changed', (d) => `changed the members of department ${q(d.name)}`),
  e('team.created', 'Teams', 'USER', 'A team was created', (d) => `created team ${q(d.name)}`),
  e('team.updated', 'Teams', 'USER', 'A team was changed', (d) => `updated team ${q(d.name)}`),
  e('team.deleted', 'Teams', 'USER', 'A team was deleted', (d) => `deleted team ${q(d.name)}`),
  e('team.members_changed', 'Teams', 'USER', 'Team membership changed', (d) => `changed the members of team ${q(d.name)}`),
  // Roles & permissions
  e('role.created', 'Roles & permissions', 'SECURITY', 'A custom role was created', (d) => `created role ${q(d.name)}`),
  e('role.updated', 'Roles & permissions', 'SECURITY', 'A custom role was changed', (d) => `updated role ${q(d.name)}`),
  e('role.deleted', 'Roles & permissions', 'SECURITY', 'A custom role was deleted', (d) => `deleted role ${q(d.name)}`),
  e('permission.created', 'Roles & permissions', 'SECURITY', 'A custom permission was created', (d) => `created permission ${d.key}`),
  e('permission.deleted', 'Roles & permissions', 'SECURITY', 'A custom permission was deleted', (d) => `deleted permission ${d.key}`),
  e('permission.updated', 'Roles & permissions', 'SECURITY', 'A custom permission was changed', (d) => `updated permission ${d.key}`),
  e('role.assigned', 'Roles & permissions', 'SECURITY', 'A custom role was assigned to a user', (d) => `gave ${d.email ?? 'a member'} the role ${q(d.name)}`),
  e('role.unassigned', 'Roles & permissions', 'SECURITY', 'A custom role was taken away from a user', (d) => `removed the role ${q(d.name)} from ${d.email ?? 'a member'}`),
  e('user.permission_overridden', 'Roles & permissions', 'SECURITY', "A user's permission was explicitly allowed or denied", (d) => `${d.effect === 'DENY' ? 'denied' : 'allowed'} ${d.permission} for ${d.email ?? 'a member'}`),
  e('user.permission_override_removed', 'Roles & permissions', 'SECURITY', 'A per-user permission override was removed', (d) => `removed the ${d.permission} override of ${d.email ?? 'a member'}`),
  // Developer platform
  e('apikey.created', 'API keys', 'API', 'An API key was generated', (d) => `generated API key ${q(d.name)}`),
  e('apikey.updated', 'API keys', 'API', 'An API key was changed', (d) => `updated API key ${q(d.name)}`),
  e('apikey.regenerated', 'API keys', 'API', 'An API key was regenerated', (d) => `regenerated API key ${q(d.name)}`),
  e('apikey.revoked', 'API keys', 'API', 'An API key was deactivated', (d) => `deactivated API key ${q(d.name)}`),
  e('apikey.deleted', 'API keys', 'API', 'An API key was deleted', (d) => `deleted API key ${q(d.name)}`),
  e('webhook.created', 'Webhooks', 'API', 'A webhook endpoint was added', (d) => `added webhook ${d.url}`),
  e('webhook.updated', 'Webhooks', 'API', 'A webhook endpoint was changed', (d) => `updated webhook ${d.url}`),
  e('webhook.deleted', 'Webhooks', 'API', 'A webhook endpoint was removed', (d) => `removed webhook ${d.url}`),
  e('webhook.secret_rotated', 'Webhooks', 'SECURITY', 'A webhook signing secret was rotated', (d) => `rotated the signing secret of webhook ${d.url}`),
  e('webhook.disabled', 'Webhooks', 'SYSTEM', 'A webhook was disabled after repeated failures', (d) => `webhook ${d.url} was disabled after ${d.failures} failed deliveries`),
  e('webhook.test', 'Webhooks', 'API', 'Test event sent from the dashboard', () => 'sent a test webhook'),
  e('oauth_app.created', 'Developer', 'API', 'An OAuth app was registered', (d) => `registered OAuth app ${q(d.name)}`),
  e('oauth_app.deleted', 'Developer', 'API', 'An OAuth app was deleted', (d) => `deleted OAuth app ${q(d.name)}`),
  e('oauth_app.updated', 'Developer', 'API', 'An OAuth app was changed', (d) => `updated OAuth app ${q(d.name)}`),
  e('oauth_app.secret_rotated', 'Developer', 'SECURITY', 'An OAuth app client secret was rotated', (d) => `rotated the client secret of OAuth app ${q(d.name)}`),
  e('personal_token.created', 'Developer', 'API', 'A personal access token was created', (d) => `created personal access token ${q(d.name)}`, false),
  e('personal_token.revoked', 'Developer', 'API', 'A personal access token was revoked', (d) => `revoked personal access token ${q(d.name)}`, false),
  e('integration.connected', 'Integrations', 'API', 'An integration was connected', (d) => `connected ${d.providerName ?? d.provider}`),
  e('integration.disconnected', 'Integrations', 'API', 'An integration was disconnected', (d) => `disconnected ${d.providerName ?? d.provider}`),
  e('integration.error', 'Integrations', 'SYSTEM', 'An integration stopped working', (d) => `${d.providerName ?? d.provider} reported an error: ${d.error ?? 'unknown'}`),
  // Storage
  e('file.uploaded', 'Storage', 'USER', 'A file was uploaded', (d) => `uploaded ${q(d.name)}`),
  e('file.deleted', 'Storage', 'USER', 'A file was deleted', (d) => `deleted ${q(d.name)}`),
  // Billing
  e('organization.suspended', 'Organization', 'ORGANIZATION', 'The organization was suspended by the platform', (d) => `suspended the organization${d.reason ? ` (${d.reason})` : ''}`, false),
  e('organization.reactivated', 'Organization', 'ORGANIZATION', 'The organization was reactivated by the platform', () => 'reactivated the organization', false),
  // CRM
  e('lead.created', 'Leads', 'ORGANIZATION', 'A lead was created', (d) => `created lead ${q(d.name)}`),
  e('lead.updated', 'Leads', 'ORGANIZATION', 'A lead was changed', (d) => `updated lead ${q(d.name)}`),
  e('lead.assigned', 'Leads', 'ORGANIZATION', 'A lead was assigned', (d) => (d.employeeName ? `assigned lead ${q(d.name)} to ${d.employeeName}` : `unassigned lead ${q(d.name)}`)),
  e('lead.status_changed', 'Leads', 'ORGANIZATION', 'A lead moved to another status', (d) => `moved lead ${q(d.name)} from ${d.from} to ${d.to}`),
  e('lead.closed', 'Leads', 'ORGANIZATION', 'A lead was closed', (d) => `closed lead ${q(d.name)} as ${String(d.outcome ?? '').toLowerCase()}`),
  e('lead.note_added', 'Leads', 'ORGANIZATION', 'A note was added to a lead', () => 'added a note to a lead', false),
  e('lead.deleted', 'Leads', 'ORGANIZATION', 'A lead was deleted', (d) => `deleted lead ${q(d.name)}`),
  e('task.created', 'Tasks', 'ORGANIZATION', 'A task was created', (d) => `created task ${q(d.title)}`),
  e('task.updated', 'Tasks', 'ORGANIZATION', 'A task was changed', (d) => `updated task ${q(d.title)}`),
  e('task.completed', 'Tasks', 'ORGANIZATION', 'A task was completed', (d) => `completed task ${q(d.title)}`),
  e('task.deleted', 'Tasks', 'ORGANIZATION', 'A task was deleted', (d) => `deleted task ${q(d.title)}`),
  // AI usage and credits (one entry per AI action; not delivered to webhooks)
  e('credits.used', 'Credits', 'API', 'An AI feature was used', (d) => `used ${d.credits} credit${d.credits === 1 ? '' : 's'} for ${String(d.label ?? d.feature).toLowerCase()}`, false),
  e('credits.granted', 'Credits', 'ORGANIZATION', 'Extra credits were added', (d) => `added ${d.credits} credits`, false),
  e('billing.subscription_updated', 'Billing', 'ORGANIZATION', 'The plan or billing cycle changed', (d) => `changed the plan to ${d.planName ?? d.planKey}`),
  e('billing.subscription_canceled', 'Billing', 'ORGANIZATION', 'The subscription was canceled', () => 'canceled the subscription'),
  e('billing.invoice_created', 'Billing', 'ORGANIZATION', 'An invoice was issued', (d) => `invoice ${d.number} was issued`),
  e('billing.invoice_paid', 'Billing', 'ORGANIZATION', 'An invoice was paid', (d) => `invoice ${d.number} was paid`),
  e('billing.payment_failed', 'Billing', 'ORGANIZATION', 'A payment failed', (d) => `a payment for invoice ${d.number ?? ''} failed`),
  e('billing.usage_threshold', 'Billing', 'SYSTEM', 'A usage limit is nearly reached', (d) => `${d.metric} usage reached ${d.percent}% of the plan limit`),
  e('billing.trial_expiring', 'Billing', 'SYSTEM', 'The free trial ends within a day', () => 'the free trial ends within a day'),
  e('billing.subscription_renewed', 'Billing', 'SYSTEM', 'The subscription was renewed', (d) => `the ${d.planName ?? d.planKey ?? ''} subscription was renewed`),
  e('credits.low', 'Credits', 'SYSTEM', 'Credits are running low', (d) => `AI credits dropped to ${d.percent}% (${d.remaining} left)`, false),
  e('billing.trial_expired', 'Billing', 'SYSTEM', 'The free trial ended', () => 'the free trial ended'),
  e('billing.subscription_expired', 'Billing', 'SYSTEM', 'The subscription ended', (d) => `the ${d.planName ?? d.planKey ?? ''} subscription ended`),
  e('billing.subscription_paused', 'Billing', 'SYSTEM', 'The subscription was paused', (d) => `the ${d.planName ?? d.planKey ?? ''} subscription was paused`),
  e('billing.subscription_resumed', 'Billing', 'ORGANIZATION', 'A scheduled cancellation was undone', (d) => `resumed the ${d.planName ?? d.planKey ?? ''} subscription`),
  e('billing.coupon_applied', 'Billing', 'ORGANIZATION', 'A coupon was applied', (d) => `applied coupon ${d.code}`),
  e('billing.payment_method_added', 'Billing', 'ORGANIZATION', 'A payment method was added', (d) => `added payment method ${d.label ?? ''}`),
  e('billing.payment_method_removed', 'Billing', 'ORGANIZATION', 'A payment method was removed', (d) => `removed payment method ${d.label ?? ''}`),
  e('billing.account_updated', 'Billing', 'ORGANIZATION', 'Billing details changed', () => 'updated the billing details'),
  // Security
  e('security.settings_updated', 'Security', 'SECURITY', 'Security policies changed', (d) => `updated security settings${d.section ? ` (${d.section})` : ''}`),
  e('security.ip_blocked', 'Security', 'SECURITY', 'An IP address was blocked', (d) => `blocked ${d.cidr}`),
  e('security.ip_unblocked', 'Security', 'SECURITY', 'An IP address was unblocked', (d) => `unblocked ${d.cidr}`),
  e('security.session_revoked', 'Security', 'SECURITY', 'A session was signed out remotely', (d) => `signed out a session${d.email ? ` of ${d.email}` : ''}`),
  // Settings
  e('settings.updated', 'Settings', 'ORGANIZATION', 'Organization or AI settings changed', (d) => `updated ${d.section ?? 'settings'}`),
  // Notifications
  e('notification.announcement', 'Notifications', 'ORGANIZATION', 'An announcement was sent to members', (d) => `sent the announcement ${q(d.title)} to ${d.recipients} ${d.recipients === 1 ? 'member' : 'members'}`),
  // Integrations (reconnect / credential update)
  e('integration.updated', 'Integrations', 'API', 'An integration was reconnected or its settings changed', (d) => `updated the ${d.providerName ?? d.provider} integration`),
];

const BY_TYPE = new Map(EVENT_CATALOG.map((d) => [d.type, d]));

export function getEventDefinition(type: string): EventDefinition | undefined {
  return BY_TYPE.get(type);
}

/** Event types a webhook may subscribe to ("*" = all). */
export const WEBHOOK_EVENT_TYPES: readonly string[] = EVENT_CATALOG.filter((d) => d.webhook !== false).map((d) => d.type);
