/**
 * Mock notification center (`/organizations/:orgId/notifications`): the signed-in member's own
 * notifications (list, unread count, read / unread / read-all / delete), per-category channel
 * preferences and organization announcements. Mirrors
 * services/authentication-service/src/foundation/notifications.
 *
 * Other modules can notify people with `notify(db, { organizationId, userIds | roles | permission, … })`.
 */
import type {
  NotificationCategoryPreference,
  NotificationChannel,
  NotificationChannelInfo,
  NotificationItem,
  NotificationPreferences,
  NotificationSeverity,
} from "@/foundation/notifications/types";
import type { SystemRole } from "@/foundation/shared/types";
import data from "../data/notifications.json";
import { badRequest, matchesSearch, notFound, nowIso, paginate, prng, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID, SEED_USERS } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import { effectivePermissions } from "../core/views";

/* ── tables ──────────────────────────────────────────────────────────── */

export interface NotificationRow extends NotificationItem {
  organizationId: string;
  userId: string;
  /** Removed from the notification center (deleted, or in-app turned off for the category). */
  archivedAt: string | null;
  data: Record<string, unknown> | null;
}

export interface NotificationPreferenceRow {
  organizationId: string;
  userId: string;
  category: string;
  channels: Record<NotificationChannel, boolean>;
  updatedAt: string;
}

export const notificationsTable = (db: MockDb) => table<NotificationRow>(db, "notifications");
const prefsTable = (db: MockDb) => table<NotificationPreferenceRow>(db, "notificationPreferences");

const CHANNELS = data.channels.map((c) => c.key) as NotificationChannel[];
const CHANNEL_NAMES = Object.fromEntries(data.channels.map((c) => [c.key, c.name])) as Record<NotificationChannel, string>;
const CATEGORY_KEYS = data.categories.map((c) => c.key);
const SEVERITIES: NotificationSeverity[] = ["INFO", "SUCCESS", "WARNING", "CRITICAL"];
const ROLES: SystemRole[] = ["OWNER", "ADMIN", "MANAGER", "MEMBER", "VIEWER"];

const defaults = (category: string): Record<NotificationChannel, boolean> => {
  const def = data.categories.find((c) => c.key === category) ?? data.categories.find((c) => c.key === "system")!;
  return { inApp: true, email: def.email, sms: false, push: false, whatsapp: false };
};

function channelsFor(db: MockDb, organizationId: string, userId: string, category: string) {
  const saved = prefsTable(db).find((p) => p.organizationId === organizationId && p.userId === userId && p.category === category);
  return saved ? { ...defaults(category), ...saved.channels } : defaults(category);
}

export const notificationView = (n: NotificationRow): NotificationItem => ({
  id: n.id,
  type: n.type,
  category: n.category,
  title: n.title,
  body: n.body,
  severity: n.severity,
  link: n.link,
  readAt: n.readAt,
  createdAt: n.createdAt,
});

/* ── notify (for other modules) ──────────────────────────────────────── */

export interface NotifyInput {
  organizationId: string;
  /** Explicit recipients … */
  userIds?: string[];
  /** … and/or every active member with one of these base roles … */
  roles?: SystemRole[];
  /** … and/or every active member holding this effective permission. */
  permission?: string;
  category: string;
  type: string;
  title: string;
  body?: string | null;
  severity?: NotificationSeverity;
  link?: string | null;
  data?: Record<string, unknown> | null;
}

/**
 * Write one notification per recipient (active members only), honouring each recipient's in-app
 * preference for the category like the real NotificationService. Returns the recipient count.
 */
export function notify(db: MockDb, input: NotifyInput): { recipients: number; notificationIds: string[] } {
  const members = db.memberships.filter((m) => m.organizationId === input.organizationId && m.status === "ACTIVE");
  const wanted = members.filter(
    (m) =>
      input.userIds?.includes(m.userId) ||
      input.roles?.includes(m.role) ||
      (!!input.permission && effectivePermissions(db, m).includes(input.permission)),
  );
  const now = nowIso();
  const ids: string[] = [];
  for (const m of wanted) {
    const channels = channelsFor(db, input.organizationId, m.userId, input.category);
    const row: NotificationRow = {
      id: uid("ntf"),
      organizationId: input.organizationId,
      userId: m.userId,
      type: input.type,
      category: input.category,
      title: input.title,
      body: input.body ?? null,
      severity: input.severity ?? "INFO",
      link: input.link ?? null,
      readAt: null,
      createdAt: now,
      archivedAt: channels.inApp ? null : now,
      data: input.data ?? null,
    };
    notificationsTable(db).unshift(row);
    ids.push(row.id);
  }
  return { recipients: ids.length, notificationIds: ids };
}

/* ── routes ──────────────────────────────────────────────────────────── */

const mine = (ctx: OrgContext) => notificationsTable(ctx.db).filter((n) => n.organizationId === ctx.organizationId && n.userId === ctx.user.id && !n.archivedAt);

function requireMine(ctx: OrgContext): NotificationRow {
  const n = mine(ctx).find((x) => x.id === ctx.params.notificationId);
  if (!n) throw notFound("Notification", "NOTIFICATION_NOT_FOUND");
  return n;
}

function checkCategory(category: string | undefined) {
  if (category !== undefined && !CATEGORY_KEYS.includes(category)) throw badRequest(`category must be one of ${CATEGORY_KEYS.join(", ")}`);
}

/** Which channels this person can turn on, and why not (SMS / WhatsApp need a phone number). */
function channelInfo(ctx: OrgContext): NotificationChannelInfo[] {
  const phone = !!ctx.user.phone;
  return CHANNELS.map((key) => {
    const needsPhone = key === "sms" || key === "whatsapp";
    const available = !needsPhone || phone;
    return { key, name: CHANNEL_NAMES[key], available, reason: available ? null : "Add a phone number to your profile to receive messages." };
  });
}

function preferences(ctx: OrgContext): NotificationPreferences {
  return {
    channels: channelInfo(ctx),
    categories: data.categories.map(
      (c): NotificationCategoryPreference => ({ key: c.key, name: c.name, description: c.description, channels: channelsFor(ctx.db, ctx.organizationId, ctx.user.id, c.key) }),
    ),
  };
}

function routes(r: Router) {
  const read = { permission: "notification:read" };

  r.org.get(
    "/notifications",
    (ctx) => {
      const q = ctx.query;
      const category = qs.str(q, "category");
      const severity = qs.str(q, "severity");
      const unread = qs.bool(q, "unread");
      const search = qs.str(q, "search");
      checkCategory(category);
      if (severity && !SEVERITIES.includes(severity as NotificationSeverity)) throw badRequest(`severity must be one of ${SEVERITIES.join(", ")}`);
      const rows = mine(ctx).filter(
        (n) => (!category || n.category === category) && (!severity || n.severity === severity) && (!unread || !n.readAt) && matchesSearch(search, n.title, n.body),
      );
      const page = paginate(rows, { ...q, sort: "createdAt", order: "desc" }, { sorters: { createdAt: (n) => n.createdAt }, defaultSort: "createdAt" });
      return { ...page, items: page.items.map(notificationView) };
    },
    read,
  );

  r.org.get("/notifications/unread-count", (ctx) => ({ count: mine(ctx).filter((n) => !n.readAt).length }), read);

  r.org.post(
    "/notifications/read-all",
    (ctx) => {
      const category = typeof ctx.body?.category === "string" ? ctx.body.category : undefined;
      checkCategory(category);
      const now = nowIso();
      const rows = mine(ctx).filter((n) => !n.readAt && (!category || n.category === category));
      rows.forEach((n) => (n.readAt = now));
      return { count: rows.length };
    },
    read,
  );

  r.org.get("/notifications/preferences", (ctx) => preferences(ctx), read);

  r.org.put(
    "/notifications/preferences",
    (ctx) => {
      const entries = ctx.body?.categories;
      if (!Array.isArray(entries) || entries.length > 50) throw badRequest("categories must be an array");
      const available = new Map(channelInfo(ctx).map((c) => [c.key, c]));
      for (const entry of entries as { key?: unknown; channels?: unknown }[]) {
        if (typeof entry?.key !== "string" || !CATEGORY_KEYS.includes(entry.key)) throw badRequest(`Unknown notification category "${String(entry?.key)}"`);
        if (!entry.channels || typeof entry.channels !== "object") throw badRequest("channels must be an object");
        for (const [ch, value] of Object.entries(entry.channels as Record<string, unknown>)) {
          if (!CHANNELS.includes(ch as NotificationChannel) || typeof value !== "boolean") throw badRequest(`Unknown channel setting "${ch}"`);
          const info = available.get(ch as NotificationChannel)!;
          if (value && !info.available) {
            throw badRequest(`${info.name} notifications are not available: ${info.reason}`, "NOTIFICATION_CHANNEL_UNAVAILABLE", { channel: ch });
          }
        }
      }
      const before = preferences(ctx);
      const store = prefsTable(ctx.db);
      for (const entry of entries as { key: string; channels: Partial<Record<NotificationChannel, boolean>> }[]) {
        const merged = { ...channelsFor(ctx.db, ctx.organizationId, ctx.user.id, entry.key), ...entry.channels };
        const existing = store.find((p) => p.organizationId === ctx.organizationId && p.userId === ctx.user.id && p.category === entry.key);
        if (existing) Object.assign(existing, { channels: merged, updatedAt: nowIso() });
        else store.push({ organizationId: ctx.organizationId, userId: ctx.user.id, category: entry.key, channels: merged, updatedAt: nowIso() });
      }
      const after = preferences(ctx);
      const snapshot = (p: NotificationPreferences) => Object.fromEntries(p.categories.map((c) => [c.key, c.channels]));
      const oldSnap = snapshot(before);
      const newSnap = snapshot(after);
      const changed = Object.keys(newSnap).filter((k) => JSON.stringify(oldSnap[k]) !== JSON.stringify(newSnap[k]));
      if (changed.length) {
        logAudit(ctx, {
          module: "Notifications",
          action: "UPDATE",
          entityType: "NotificationPreference",
          entityId: ctx.user.id,
          oldValue: Object.fromEntries(changed.map((k) => [k, oldSnap[k]])),
          newValue: Object.fromEntries(changed.map((k) => [k, newSnap[k]])),
        });
      }
      return after;
    },
    read,
  );

  r.org.post(
    "/notifications/announcements",
    (ctx) => {
      const b = ctx.body ?? {};
      const title = typeof b.title === "string" ? b.title.trim() : "";
      if (title.length < 2 || title.length > 120) throw badRequest("title must be between 2 and 120 characters");
      const body = typeof b.body === "string" && b.body.trim() ? b.body.trim() : null;
      if (body && body.length > 1000) throw badRequest("body must be 1000 characters or fewer");
      const severity = (b.severity ?? "INFO") as NotificationSeverity;
      if (!SEVERITIES.includes(severity)) throw badRequest(`severity must be one of ${SEVERITIES.join(", ")}`);
      const link = typeof b.link === "string" && b.link.trim() ? b.link.trim() : null;
      if (link && (!/^\/(?!\/)\S*$/.test(link) || link.length > 300)) throw badRequest('link must be an in-app path starting with "/"');
      if (b.roles !== undefined && (!Array.isArray(b.roles) || b.roles.some((x: unknown) => !ROLES.includes(x as SystemRole)))) throw badRequest(`roles must be any of ${ROLES.join(", ")}`);
      const roles: SystemRole[] = Array.isArray(b.roles) && b.roles.length ? [...new Set(b.roles as SystemRole[])] : ROLES;

      const result = notify(ctx.db, {
        organizationId: ctx.organizationId,
        roles,
        category: "system",
        type: "notification.announcement",
        title,
        body,
        severity,
        link,
        data: { senderId: ctx.user.id },
      });
      const id = result.notificationIds[0] ?? ctx.organizationId;
      logAudit(ctx, { module: "Notifications", action: "CREATE", entityType: "Announcement", entityId: id, newValue: { id, title, severity, roles, recipients: result.recipients } });
      logActivity(ctx, {
        category: "ORGANIZATION",
        action: "notification.announcement",
        description: `sent the announcement "${title}" to ${result.recipients} ${result.recipients === 1 ? "member" : "members"}`,
        metadata: { title, recipients: result.recipients, roles },
      });
      return { recipients: result.recipients };
    },
    { permission: "notification:manage" },
  );

  r.org.post(
    "/notifications/:notificationId/read",
    (ctx) => {
      const n = requireMine(ctx);
      if (!n.readAt) n.readAt = nowIso();
      return notificationView(n);
    },
    read,
  );

  r.org.post(
    "/notifications/:notificationId/unread",
    (ctx) => {
      const n = requireMine(ctx);
      n.readAt = null;
      return notificationView(n);
    },
    read,
  );

  r.org.delete(
    "/notifications/:notificationId",
    (ctx) => {
      requireMine(ctx).archivedAt = nowIso();
      return { success: true };
    },
    read,
  );
}

/* ── seed ────────────────────────────────────────────────────────────── */

interface Template {
  type: string;
  category: string;
  severity: string;
  audience: string;
  title: string;
  body: string;
  link: string | null;
}

function seedNotifications(db: MockDb) {
  const r = prng(90_210);
  const rows = notificationsTable(db);
  const templates = data.templates as Template[];
  const HOUR = 3_600_000;
  const now = Date.now();
  const demo = new Set<string>(Object.values(SEED_USERS));
  const members = db.memberships.filter((m) => m.organizationId === DEMO_ORG_ID && m.status === "ACTIVE");

  for (const m of members) {
    const perms = new Set(effectivePermissions(db, m));
    const allowed = templates.filter((t) => t.audience === "all" || perms.has(t.audience));
    // Shuffle deterministically, then fill up to the target by repeating (older) entries.
    const shuffled = [...allowed].sort(() => r.next() - 0.5);
    const target = demo.has(m.userId) ? 25 : 6;
    const picked = Array.from({ length: Math.min(target, demo.has(m.userId) ? target : shuffled.length) }, (_, i) => shuffled[i % shuffled.length]!);
    let age = r.int(10, 50) * 60_000;
    picked.forEach((t, i) => {
      const unread = i < (demo.has(m.userId) ? 6 : 2) || r.chance(0.12);
      const createdAt = new Date(now - age).toISOString();
      rows.push({
        id: `ntf_${m.userId.slice(4)}_${String(i + 1).padStart(2, "0")}`,
        organizationId: DEMO_ORG_ID,
        userId: m.userId,
        type: t.type,
        category: t.category,
        title: t.title,
        body: t.body,
        severity: t.severity as NotificationSeverity,
        link: t.link,
        readAt: unread ? null : new Date(now - age + r.int(5, 240) * 60_000).toISOString(),
        createdAt,
        archivedAt: null,
        data: null,
      });
      age += r.int(4, 40) * HOUR;
    });
  }
  rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  // A couple of saved preferences so the matrix isn't all defaults.
  const saved = prefsTable(db);
  const at = new Date(now - 12 * 24 * HOUR).toISOString();
  saved.push(
    { organizationId: DEMO_ORG_ID, userId: SEED_USERS.admin, category: "security", channels: { inApp: true, email: true, sms: true, push: true, whatsapp: false }, updatedAt: at },
    { organizationId: DEMO_ORG_ID, userId: SEED_USERS.superAdmin, category: "billing", channels: { inApp: true, email: true, sms: false, push: false, whatsapp: true }, updatedAt: at },
    { organizationId: DEMO_ORG_ID, userId: SEED_USERS.employee, category: "system", channels: { inApp: true, email: true, sms: false, push: true, whatsapp: false }, updatedAt: at },
  );
}

const mockModule: MockModule = {
  name: "notifications",
  seed: seedNotifications,
  routes,
};

export { mockModule as module };
