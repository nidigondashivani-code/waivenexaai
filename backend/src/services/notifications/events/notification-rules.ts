import { DomainEventsService, type DomainEvent, type EventData } from '#app/events/domain-events.service.js';
import type { Role } from '#app/constants/rbac.js';
import { NotificationService, type NotifyInput } from '#app/services/notifications/notification.service.js';

type Rule = Omit<NotifyInput, 'organizationId' | 'type' | 'data'>;
type RuleFn = (d: EventData, actor: string) => Rule | Rule[] | null;

const ADMINS: Role[] = ['OWNER', 'ADMIN'];
const q = (v: unknown) => (v ? `"${String(v)}"` : '');

/**
 * Domain event → who gets notified. Broadcast rules skip the person who performed the action
 * (they already know); rules addressed to an affected user always reach them.
 */
const RULES: Record<string, RuleFn> = {
  // People
  'user.invited': (d, actor) => ({
    roles: ADMINS, category: 'team', title: `${d.email} was invited`,
    body: `${actor} invited ${d.email}${d.roleName ? ` as ${d.roleName}` : ''}.`, link: '/dashboard/users',
  }),
  'user.invitation_accepted': (d) => ({
    roles: ADMINS, category: 'team', severity: 'SUCCESS', title: `${d.name ?? d.email} joined the organization`,
    body: `${d.email} accepted their invitation${d.roleName ? ` and joined as ${d.roleName}` : ''}.`, link: '/dashboard/users',
  }),
  'user.role_changed': (d, actor) =>
    d.userId
      ? {
          userIds: [d.userId], category: 'team', severity: 'WARNING', title: 'Your access changed',
          body: d.customRoles
            ? `${actor} changed your custom roles${d.customRoles.length ? ` to ${d.customRoles.join(', ')}` : ''}.`
            : `${actor} changed your role${d.roleName ? ` to ${d.roleName}` : ''}.`,
          link: '/dashboard/account',
        }
      : null,
  'user.deactivated': (d, actor) => ({
    roles: ADMINS, category: 'security', severity: 'WARNING', title: `${d.email} was deactivated`, body: `By ${actor}.`, link: '/dashboard/users',
  }),
  'user.removed': (d, actor) => ({
    roles: ADMINS, category: 'security', severity: 'WARNING', title: `${d.email} was removed`, body: `By ${actor}.`, link: '/dashboard/users',
  }),
  // Roles & permissions
  'role.assigned': (d, actor) =>
    d.userId ? { userIds: [d.userId], category: 'team', title: `You were given the role ${q(d.name)}`, body: `By ${actor}.`, link: '/dashboard/account' } : null,
  'role.unassigned': (d, actor) =>
    d.userId ? { userIds: [d.userId], category: 'team', severity: 'WARNING', title: `The role ${q(d.name)} was removed from you`, body: `By ${actor}.`, link: '/dashboard/account' } : null,
  'user.permission_overridden': (d, actor) =>
    d.userId
      ? {
          userIds: [d.userId], category: 'security', severity: 'WARNING',
          title: `Permission ${d.permission} was ${d.effect === 'DENY' ? 'denied' : 'granted'}`, body: `By ${actor}.`, link: '/dashboard/account',
        }
      : null,
  'role.created': (d, actor) => ({ roles: ADMINS, category: 'security', title: `Role ${q(d.name)} was created`, body: `By ${actor}.`, link: '/dashboard/roles' }),
  'role.updated': (d, actor) => ({ roles: ADMINS, category: 'security', title: `Role ${q(d.name)} was changed`, body: `By ${actor}.`, link: '/dashboard/roles' }),
  'role.deleted': (d, actor) => ({ roles: ADMINS, category: 'security', severity: 'WARNING', title: `Role ${q(d.name)} was deleted`, body: `By ${actor}.`, link: '/dashboard/roles' }),
  // Developer platform
  'apikey.created': (d, actor) => ({ roles: ADMINS, category: 'developer', title: `API key ${q(d.name)} was generated`, body: `By ${actor}.`, link: '/dashboard/api-keys' }),
  'apikey.regenerated': (d, actor) => ({ roles: ADMINS, category: 'developer', severity: 'WARNING', title: `API key ${q(d.name)} was regenerated`, body: `By ${actor}. The previous key no longer works.`, link: '/dashboard/api-keys' }),
  'apikey.revoked': (d, actor) => ({ roles: ADMINS, category: 'developer', severity: 'WARNING', title: `API key ${q(d.name)} was deactivated`, body: `By ${actor}.`, link: '/dashboard/api-keys' }),
  'apikey.deleted': (d, actor) => ({ roles: ADMINS, category: 'developer', severity: 'WARNING', title: `API key ${q(d.name)} was deleted`, body: `By ${actor}.`, link: '/dashboard/api-keys' }),
  'webhook.disabled': (d) => ({
    permission: 'webhook:update', category: 'developer', severity: 'CRITICAL', title: 'A webhook endpoint was disabled',
    body: `${d.url} was disabled after ${d.failures} consecutive failed deliveries. Fix the endpoint and re-enable it.`, link: '/dashboard/webhooks',
  }),
  'webhook.secret_rotated': (d, actor) => ({ roles: ADMINS, category: 'developer', title: 'A webhook signing secret was rotated', body: `${actor} rotated the secret of ${d.url}.`, link: '/dashboard/webhooks' }),
  // Integrations
  'integration.connected': (d, actor) => ({ permission: 'integration:manage', category: 'integrations', severity: 'SUCCESS', title: `${d.providerName ?? d.provider} connected`, body: `By ${actor}.`, link: '/dashboard/integrations' }),
  'integration.disconnected': (d, actor) => ({ permission: 'integration:manage', category: 'integrations', severity: 'WARNING', title: `${d.providerName ?? d.provider} disconnected`, body: `By ${actor}.`, link: '/dashboard/integrations' }),
  'integration.error': (d) => ({
    permission: 'integration:manage', category: 'integrations', severity: 'CRITICAL', title: `${d.providerName ?? d.provider} stopped working`,
    body: d.error ? String(d.error) : 'The connection could not be verified. Reconnect it to resume.', link: '/dashboard/integrations',
  }),
  // Security
  'security.settings_updated': (d, actor) => ({ roles: ADMINS, category: 'security', severity: 'WARNING', title: 'Security settings changed', body: `${actor} updated ${d.section ?? 'the security policy'}.`, link: '/dashboard/security' }),
  'security.ip_blocked': (d, actor) => ({ roles: ADMINS, category: 'security', severity: 'WARNING', title: `${d.cidr} was blocked`, body: `By ${actor}.`, link: '/dashboard/security' }),
  'security.ip_unblocked': (d, actor) => ({ roles: ADMINS, category: 'security', title: `${d.cidr} was unblocked`, body: `By ${actor}.`, link: '/dashboard/security' }),
  'security.session_revoked': (d, actor) =>
    d.userId
      ? {
          userIds: [d.userId], category: 'security', severity: 'WARNING',
          title: d.count ? 'You were signed out of your sessions' : 'One of your sessions was signed out',
          body: `${actor} signed out ${d.count ? `${d.count} of your sessions` : 'a session'}. If this wasn't expected, change your password.`,
          link: '/dashboard/account',
        }
      : null,
  // Billing
  'billing.subscription_updated': (d, actor) => ({ permission: 'billing:manage', category: 'billing', title: `Plan changed to ${d.planName ?? d.planKey}`, body: `By ${actor}.`, link: '/dashboard/billing' }),
  'billing.subscription_canceled': (_d, actor) => ({ permission: 'billing:manage', category: 'billing', severity: 'WARNING', title: 'Subscription canceled', body: `By ${actor}.`, link: '/dashboard/billing' }),
  'billing.invoice_created': (d) => ({ permission: 'billing:manage', category: 'billing', title: `Invoice ${d.number} issued`, link: '/dashboard/billing' }),
  'billing.invoice_paid': (d) => ({ permission: 'billing:manage', category: 'billing', severity: 'SUCCESS', title: `Invoice ${d.number} paid`, link: '/dashboard/billing' }),
  'billing.payment_failed': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'CRITICAL', title: 'A payment failed',
    body: `${d.number ? `The payment for invoice ${d.number} failed` : 'A payment failed'}${d.reason ? `: ${d.reason}` : ''}. Update your payment method to avoid interruption.`,
    link: '/dashboard/billing',
  }),
  'billing.trial_expiring': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'WARNING', title: 'Your free trial ends in 1 day',
    body: `The trial ends on ${String(d.endsAt).slice(0, 10)}. Choose a plan to keep your agents, calls and knowledge base running.`, link: '/dashboard/billing',
  }),
  'billing.trial_expired': () => ({
    permission: 'billing:manage', category: 'billing', severity: 'CRITICAL', title: 'Your free trial has ended',
    body: 'Premium features are locked until you choose a plan. Your data, users, agents and knowledge base are kept.', link: '/dashboard/billing',
  }),
  'billing.subscription_expired': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'CRITICAL', title: `Your ${d.planName ?? ''} subscription has ended`.replace('  ', ' '),
    body: 'Premium features are locked until you renew or choose a plan. Nothing has been deleted.', link: '/dashboard/billing',
  }),
  'billing.subscription_renewed': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'SUCCESS', title: `${d.planName ?? 'Subscription'} renewed`,
    body: `Your credits have been refilled.${d.nextBillingDate ? ` Next billing date: ${String(d.nextBillingDate).slice(0, 10)}.` : ''}`, link: '/dashboard/billing',
  }),
  'billing.subscription_paused': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'WARNING', title: `${d.planName ?? 'Subscription'} paused`,
    body: 'Premium features are locked while the subscription is paused.', link: '/dashboard/billing',
  }),
  'credits.low': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: 'WARNING', title: 'AI credits are running low',
    body: `${d.remaining} of ${d.total} credits are left (${d.percent}%). Upgrade or renew to avoid interruptions.`, link: '/dashboard/billing',
  }),
  'billing.usage_threshold': (d) => ({
    permission: 'billing:manage', category: 'billing', severity: Number(d.percent) >= 100 ? 'CRITICAL' : 'WARNING',
    title: `${String(d.metric).replace(/_/g, ' ')} at ${d.percent}% of your plan`, body: 'Upgrade the plan or reduce usage to avoid interruptions.',
    link: d.metric === 'storage' ? '/dashboard/storage' : '/dashboard/billing',
  }),
};

export const NOTIFIED_EVENT_TYPES = Object.keys(RULES);

/** Subscribes to domain events and turns the ones in RULES into notifications. */
export class NotificationRules {
  constructor(
    private readonly events: DomainEventsService,
    private readonly notifications: NotificationService,
  ) {}

  start(): void {
    this.events.subscribe('notifications', (event) => this.handle(event));
  }

  async handle(event: DomainEvent): Promise<void> {
    const rule = RULES[event.type];
    if (!rule || !event.organizationId) return;
    const { __target, ...data } = event.data;
    const actor = event.actor.label ?? (event.actor.type === 'api_key' ? 'An API key' : 'System');
    const built = rule(data, actor);
    for (const r of built ? ([] as Rule[]).concat(built) : []) {
      const targeted = !!r.userIds?.length && !r.roles && !r.permission;
      await this.notifications.notify({
        ...r,
        organizationId: event.organizationId,
        type: event.type,
        excludeUserIds: targeted || event.actor.type !== 'user' ? [] : [event.actor.id],
        data: { eventId: event.id, ...(__target ? { target: __target } : {}) },
      });
    }
  }
}
