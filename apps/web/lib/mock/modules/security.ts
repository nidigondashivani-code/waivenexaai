/**
 * Mock Security module (`/organizations/:orgId/security/*`): organization policies (2FA, password,
 * sessions, login methods, domains, IP allowlist, SSO), the posture score, members' active sessions
 * and devices, login history (from AUTH activity) and blocked IPs. Mirrors
 * services/authentication-service/src/foundation/security.
 */
import type { BlockedIp, LoginEvent, LoginMethod, MemberSession, OidcDiscovery, SecurityScore, SecurityScoreFactor, SecuritySettings } from "@/foundation/security/types";
import { LOGIN_METHODS } from "@/foundation/security/types";
import { API_URL } from "@/lib/api/client";
import { badRequest, conflict, daysAgo, daysFromNow, forbidden, minutesAgo, MockHttpError, notFound, nowIso, paginate, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { clearSession } from "../session";
import { browserName, logActivity, logAudit, MOCK_IP } from "../core/logs";
import { ROLE_RANK } from "../core/rbac";
import { DEMO_ORG_ID } from "../core/seed";
import { singleton, table, type AccountRow, type MockDb, type SessionRow } from "../core/tables";
import { userSummary } from "../core/views";
import accountData from "../data/account.json";
import data from "../data/security.json";
import { isStaleKey, keys as apiKeyRows } from "./apikeys";
import { dispatchWebhookEvent } from "./webhooks";

const MODULE = "Security";

/* ── user agents ────────────────────────────────────────────────────────── */

export interface ParsedUserAgent {
  browser: string | null;
  os: string | null;
  device: MemberSession["device"];
  label: string | null;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, "Edge"],
  [/OPR\/(\d+)/, "Opera"],
  [/SamsungBrowser\/(\d+)/, "Samsung Internet"],
  [/Firefox\/(\d+)/, "Firefox"],
  [/FxiOS\/(\d+)/, "Firefox"],
  [/CriOS\/(\d+)/, "Chrome"],
  [/Chrome\/(\d+)/, "Chrome"],
  [/Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Windows NT/, "Windows"],
  [/iPhone|iPad|iPod/, "iOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Android/, "Android"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

/** Same summary as the API's parseUserAgent: "Chrome 131 on macOS", device class. */
export function parseUserAgent(ua: string | null | undefined): ParsedUserAgent {
  if (!ua) return { browser: null, os: null, device: "unknown", label: null };
  if (/bot|crawler|spider|curl|wget|httpclient|python-requests|node-fetch|axios|postman/i.test(ua)) {
    const tool = ua.split(/[/ ]/)[0] || "Bot";
    return { browser: tool, os: null, device: "bot", label: tool };
  }
  let browser: string | null = null;
  for (const [re, name] of BROWSERS) {
    const m = ua.match(re);
    if (m) {
      browser = `${name} ${m[1]}`;
      break;
    }
  }
  const os = SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null;
  const device = /iPad|Tablet/.test(ua) ? "tablet" : /Mobi|iPhone|Android.*Mobile/.test(ua) ? "mobile" : "desktop";
  return { browser, os, device, label: browser && os ? `${browser} on ${os}` : (browser ?? os) };
}

/* ── IP addresses ───────────────────────────────────────────────────────── */

interface ParsedCidr {
  family: "ipv4" | "ipv6";
  address: string;
  prefix: number;
}

const ipv4 = (s: string) => {
  const parts = s.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return null;
  return parts.reduce((n, p) => n * 256 + Number(p), 0);
};
const isIpv6 = (s: string) => /^[0-9a-f:]+$/i.test(s) && s.includes(":") && (s.match(/::/g) ?? []).length <= 1 && s.split(":").length <= 8;

export function parseCidr(value: string): ParsedCidr | null {
  const [address = "", prefixText, extra] = value.trim().split("/");
  if (extra !== undefined) return null;
  const family = ipv4(address) !== null ? "ipv4" : isIpv6(address) ? "ipv6" : null;
  if (!family) return null;
  const max = family === "ipv4" ? 32 : 128;
  if (prefixText !== undefined && !/^\d{1,3}$/.test(prefixText)) return null;
  const prefix = prefixText === undefined ? max : Number(prefixText);
  if (prefix < 0 || prefix > max) return null;
  return { family, address: address.toLowerCase(), prefix };
}

export const isValidCidr = (value: string) => parseCidr(value) !== null;

/** "10.0.0.1" for a single address, "10.0.0.0/8" for ranges (like the API). */
export function canonicalCidr(value: string): string {
  const p = parseCidr(value)!;
  return p.prefix === (p.family === "ipv4" ? 32 : 128) ? p.address : `${p.address}/${p.prefix}`;
}

/** IPv4 range check (IPv6 ranges only match exactly). */
export function ipMatches(ip: string, cidrs: string[]): boolean {
  const n = ipv4(ip);
  return cidrs.some((c) => {
    const p = parseCidr(c);
    if (!p) return false;
    if (p.family === "ipv6" || n === null) return p.address === ip.toLowerCase();
    const base = ipv4(p.address)!;
    const size = 2 ** (32 - p.prefix);
    return Math.floor(n / size) === Math.floor(base / size);
  });
}

/* ── settings ───────────────────────────────────────────────────────────── */

/** Stored per organization; the SSO client secret is never stored (only that one was set). */
export interface SecuritySettingsRow {
  organizationId: string;
  require2fa: boolean;
  passwordMinLength: number;
  passwordRequireUpper: boolean;
  passwordRequireLower: boolean;
  passwordRequireNumber: boolean;
  passwordRequireSymbol: boolean;
  passwordExpiryDays: number | null;
  sessionTimeoutMinutes: number | null;
  maxSessionsPerUser: number | null;
  allowedDomains: string[];
  ipAllowlist: string[];
  allowedLoginMethods: LoginMethod[];
  ssoEnabled: boolean;
  ssoProtocol: "oidc" | "saml" | null;
  ssoIssuer: string | null;
  ssoClientId: string | null;
  ssoClientSecretSet: boolean;
  ssoMetadataUrl: string | null;
  ssoAutoProvision: boolean;
  ssoEnforced: boolean;
  updatedAt: string | null;
}

export const DEFAULT_SECURITY_SETTINGS = (organizationId: string): SecuritySettingsRow => ({
  organizationId,
  require2fa: false,
  passwordMinLength: 12,
  passwordRequireUpper: true,
  passwordRequireLower: true,
  passwordRequireNumber: true,
  passwordRequireSymbol: false,
  passwordExpiryDays: null,
  sessionTimeoutMinutes: null,
  maxSessionsPerUser: null,
  allowedDomains: [],
  ipAllowlist: [],
  allowedLoginMethods: ["password", "google", "microsoft", "github"],
  ssoEnabled: false,
  ssoProtocol: null,
  ssoIssuer: null,
  ssoClientId: null,
  ssoClientSecretSet: false,
  ssoMetadataUrl: null,
  ssoAutoProvision: false,
  ssoEnforced: false,
  updatedAt: null,
});

/** The organization's security settings (table `securitySettings`, keyed by organization id). */
export const securitySettings = (db: MockDb, organizationId: string) => singleton(db, "securitySettings", organizationId, DEFAULT_SECURITY_SETTINGS);

function settingsView(ctx: OrgContext): SecuritySettings {
  const s = securitySettings(ctx.db, ctx.organizationId);
  return {
    ...structuredClone(s),
    currentIp: MOCK_IP,
    ssoRedirectUri: `${API_URL}/sso/callback`,
    ssoSignInUrl: `${API_URL}/sso/${ctx.org.slug}/start`,
  };
}

const auditable = (s: SecuritySettingsRow) => {
  const { updatedAt: _u, ...rest } = s;
  return { id: s.organizationId, ...structuredClone(rest) } as Record<string, unknown>;
};

function writeSettings(ctx: OrgContext, patch: Partial<SecuritySettingsRow>, section: string): SecuritySettings {
  const s = securitySettings(ctx.db, ctx.organizationId);
  const before = auditable(s);
  Object.assign(s, patch, { updatedAt: nowIso() });
  logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "SecuritySettings", entityId: ctx.organizationId, oldValue: before, newValue: auditable(s) });
  logActivity(ctx, {
    category: "SECURITY",
    action: "security.settings_updated",
    description: `Updated security settings (${section})`,
    target: { type: "security_settings", id: ctx.organizationId },
    metadata: { section },
  });
  dispatchWebhookEvent(ctx, "security.settings_updated", { section });
  return settingsView(ctx);
}

/** The strictest policy across a person's organizations (account security page, password changes). */
export function accountPolicy(db: MockDb, userId: string) {
  const rows = db.memberships
    .filter((m) => m.userId === userId && m.status === "ACTIVE")
    .map((m) => securitySettings(db, m.organizationId));
  const minOf = (values: (number | null)[]) => {
    const v = values.filter((x): x is number => typeof x === "number");
    return v.length ? Math.min(...v) : null;
  };
  return {
    passwordMinLength: Math.max(8, ...rows.map((r) => r.passwordMinLength)),
    passwordExpiryDays: minOf(rows.map((r) => r.passwordExpiryDays)),
    sessionTimeoutMinutes: minOf(rows.map((r) => r.sessionTimeoutMinutes)),
    maxSessionsPerUser: minOf(rows.map((r) => r.maxSessionsPerUser)),
    mfaRequiredBy: rows.filter((r) => r.require2fa).flatMap((r) => db.organizations.find((o) => o.id === r.organizationId)?.name ?? []),
  };
}

/* ── SSO discovery (simulated) ──────────────────────────────────────────── */

function discoverOidc(issuer: string): OidcDiscovery {
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw badRequest(`"${issuer}" is not a valid issuer URL`, "SSO_DISCOVERY_FAILED");
  }
  const base = url.toString().replace(/\/$/, "");
  const discoveryUrl = `${base}/.well-known/openid-configuration`;
  if (/invalid|unreachable|example\.invalid/i.test(url.hostname)) throw badRequest(`Could not reach ${discoveryUrl}: getaddrinfo ENOTFOUND ${url.hostname}`, "SSO_DISCOVERY_FAILED");
  const okta = /okta/i.test(url.hostname);
  const entra = /microsoftonline/i.test(url.hostname);
  const google = /accounts\.google\.com/i.test(url.hostname);
  const path = okta ? "/oauth2/v1" : entra ? "/oauth2/v2.0" : google ? "/o/oauth2/v2" : "/protocol/openid-connect";
  return {
    issuer: base,
    discoveryUrl,
    authorizationEndpoint: `${base}${path}/${google ? "auth" : "authorize"}`,
    tokenEndpoint: `${base}${path}/token`,
    userinfoEndpoint: `${base}${path}/userinfo`,
    jwksUri: `${base}${path}/keys`,
    scopesSupported: ["openid", "email", "profile", "offline_access"],
  };
}

/* ── sessions and login history ─────────────────────────────────────────── */

export const sessionRows = (db: MockDb) => table<SessionRow>(db, "sessions");
export const isActiveSession = (s: SessionRow) => !s.revokedAt && Date.parse(s.expiresAt) > Date.now();

/** Accepted members (active or deactivated); pending invitations are not members yet. */
function memberIds(ctx: OrgContext, userId?: string): Set<string> {
  return new Set(
    ctx.db.memberships.filter((m) => m.organizationId === ctx.organizationId && m.status !== "INVITED" && (!userId || m.userId === userId)).map((m) => m.userId),
  );
}

function assertCanManage(ctx: OrgContext, targetUserId: string) {
  if (targetUserId === ctx.user.id) return;
  const target = ctx.db.memberships.find((m) => m.organizationId === ctx.organizationId && m.userId === targetUserId);
  if (!target) throw notFound("Member", "MEMBER_NOT_FOUND");
  if (ROLE_RANK[target.role] > ROLE_RANK[ctx.membership.role]) throw forbidden("You cannot manage the sessions of someone with a higher role", "CANNOT_MANAGE_HIGHER_ROLE");
}

/** Revoke sessions; signs the browser out when its own session is among them. */
export function revokeSessions(rows: SessionRow[], currentSessionId: string | null | undefined) {
  const now = nowIso();
  rows.forEach((s) => (s.revokedAt = now));
  if (currentSessionId && rows.some((s) => s.id === currentSessionId)) clearSession();
  return rows.length;
}

function memberSessionView(db: MockDb, s: SessionRow, currentId: string | null | undefined): MemberSession {
  const ua = parseUserAgent(s.userAgent);
  return {
    id: s.id,
    user: userSummary(db, s.userId),
    ip: s.ip,
    userAgent: s.userAgent,
    browser: ua.browser,
    os: ua.os,
    device: ua.device,
    deviceLabel: ua.label ?? "Unknown device",
    rememberMe: s.rememberMe,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    expiresAt: s.expiresAt,
    current: s.id === currentId,
  };
}

/* ── blocked IPs ────────────────────────────────────────────────────────── */

export interface BlockedIpRow {
  id: string;
  organizationId: string;
  cidr: string;
  reason: string | null;
  expiresAt: string | null;
  createdById: string | null;
  createdAt: string;
}

export const blockedIps = (db: MockDb) => table<BlockedIpRow>(db, "blockedIps");
const blockedView = (r: BlockedIpRow) => ({ id: r.id, cidr: r.cidr, reason: r.reason, expiresAt: r.expiresAt, createdAt: r.createdAt });

/* ── score ──────────────────────────────────────────────────────────────── */

const STALE_API_KEY_DAYS = 90;
const MFA_ADOPTION_TARGET = 0.9;

/** Points earned per factor are what the dashboard shows; the Security page shows the hints. */
export function score(db: MockDb, organizationId: string) {
  const s = securitySettings(db, organizationId);
  const members = db.memberships.filter((m) => m.organizationId === organizationId && m.status === "ACTIVE");
  const withMfa = members.filter((m) => db.accounts.find((a) => a.id === m.userId)?.mfaEnabled).length;
  const adoption = members.length ? withMfa / members.length : 0;
  const staleKeys = apiKeyRows(db).filter((k) => k.organizationId === organizationId && isStaleKey(k, STALE_API_KEY_DAYS)).length;
  const classes = [s.passwordRequireUpper, s.passwordRequireLower, s.passwordRequireNumber, s.passwordRequireSymbol].filter(Boolean).length;
  const strongPasswords = s.passwordMinLength >= 12 && classes >= 3;
  const pct = Math.round(adoption * 100);
  const f = (key: string, label: string, weight: number, passed: boolean, hint: string, credit = passed ? 1 : 0) => ({ key, label, weight, passed, hint, credit });
  const factors = [
    f("require_2fa", "Two-factor authentication required", 25, s.require2fa, s.require2fa ? "Every member must use 2FA to access the organization." : "Require 2FA for all members in Security › Authentication."),
    f(
      "mfa_adoption",
      "Members using 2FA",
      20,
      adoption >= MFA_ADOPTION_TARGET,
      `${withMfa} of ${members.length} active members (${pct}%) have 2FA on.` + (adoption >= MFA_ADOPTION_TARGET ? "" : ` Aim for at least ${MFA_ADOPTION_TARGET * 100}%.`),
      adoption,
    ),
    f("password_policy", "Strong password policy", 15, strongPasswords, strongPasswords ? `Minimum ${s.passwordMinLength} characters with ${classes} character classes.` : "Require at least 12 characters and 3 character classes."),
    f("session_timeout", "Idle session timeout", 10, !!s.sessionTimeoutMinutes, s.sessionTimeoutMinutes ? `Idle sessions end after ${s.sessionTimeoutMinutes} minutes.` : "Set an idle session timeout so unattended sessions end."),
    f(
      "ip_allowlist",
      "IP allowlist",
      10,
      s.ipAllowlist.length > 0,
      s.ipAllowlist.length ? `Access limited to ${s.ipAllowlist.length} address range${s.ipAllowlist.length === 1 ? "" : "s"}.` : "Restrict access to your office or VPN addresses.",
    ),
    f("sso", "Single sign-on", 10, s.ssoEnabled, s.ssoEnabled ? "Members can sign in with your identity provider." : "Connect your identity provider (OIDC) for central sign-in."),
    f(
      "stale_api_keys",
      "No stale API keys",
      10,
      staleKeys === 0,
      staleKeys === 0
        ? `No active API key has gone unused for ${STALE_API_KEY_DAYS} days.`
        : `${staleKeys} active API key${staleKeys === 1 ? " has" : "s have"} not been used for ${STALE_API_KEY_DAYS}+ days. Revoke unused keys.`,
    ),
  ];
  const total = Math.round(factors.reduce((t, x) => t + x.weight * x.credit, 0));
  return { score: Math.max(0, Math.min(100, total)), factors: factors.map(({ credit, ...x }) => ({ ...x, earned: Math.round(x.weight * credit) })) };
}

/* ── validation ─────────────────────────────────────────────────────────── */

const DOMAIN_PATTERN = { test: (d: string) => d.length <= 253 && /^([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(d) && d.split(".").every((l) => !l.startsWith("-") && !l.endsWith("-")) };

function intOrNull(value: unknown, field: string, min: number, max: number): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw badRequest(`${field} must be a whole number between ${min} and ${max}`, "VALIDATION_FAILED", { field });
  return value;
}

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw badRequest(`${field} must be a list of strings`, "VALIDATION_FAILED", { field });
  return value.map((v: string) => v.trim()).filter(Boolean);
}

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get("/security/score", (ctx): SecurityScore => {
    const { score: total, factors } = score(ctx.db, ctx.organizationId);
    return { score: total, factors: factors.map(({ earned: _earned, ...factor }): SecurityScoreFactor => factor) };
  }, { permission: "security:read" });
  r.org.get("/security/settings", (ctx) => settingsView(ctx), { permission: "security:read" });

  r.org.patch(
    "/security/authentication",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const patch: Partial<SecuritySettingsRow> = {};
      for (const key of ["require2fa", "passwordRequireUpper", "passwordRequireLower", "passwordRequireNumber", "passwordRequireSymbol"] as const) {
        if (b[key] === undefined) continue;
        if (typeof b[key] !== "boolean") throw badRequest(`${key} must be true or false`, "VALIDATION_FAILED", { field: key });
        patch[key] = b[key] as boolean;
      }
      if (b.passwordMinLength !== undefined) {
        const v = intOrNull(b.passwordMinLength, "passwordMinLength", 10, 64);
        if (v === null) throw badRequest("passwordMinLength is required", "VALIDATION_FAILED", { field: "passwordMinLength" });
        patch.passwordMinLength = v!;
      }
      const expiry = intOrNull(b.passwordExpiryDays, "passwordExpiryDays", 7, 730);
      if (expiry !== undefined) patch.passwordExpiryDays = expiry;
      const timeout = intOrNull(b.sessionTimeoutMinutes, "sessionTimeoutMinutes", 30, 43200);
      if (timeout !== undefined) patch.sessionTimeoutMinutes = timeout;
      const max = intOrNull(b.maxSessionsPerUser, "maxSessionsPerUser", 1, 100);
      if (max !== undefined) patch.maxSessionsPerUser = max;
      if (b.allowedLoginMethods !== undefined) {
        const methods = stringList(b.allowedLoginMethods, "allowedLoginMethods");
        if (methods.length === 0 || methods.some((m) => !(LOGIN_METHODS as readonly string[]).includes(m)) || new Set(methods).size !== methods.length)
          throw badRequest("Pick at least one valid sign-in method", "VALIDATION_FAILED", { field: "allowedLoginMethods" });
        if (methods.includes("sso") && !securitySettings(ctx.db, ctx.organizationId).ssoEnabled)
          throw badRequest("Configure and enable SSO before allowing SSO sign-in", "SSO_NOT_CONFIGURED");
        patch.allowedLoginMethods = methods as LoginMethod[];
      }
      if (patch.require2fa === true && !ctx.user.mfaEnabled)
        throw conflict("Turn on two-factor authentication for your own account before requiring it for everyone", "MFA_REQUIRED_FOR_REQUESTER");
      return writeSettings(ctx, patch, "authentication");
    },
    { permission: "security:manage" },
  );

  r.org.put(
    "/security/ip-allowlist",
    (ctx) => {
      const list = [...new Set(stringList(ctx.body.ipAllowlist, "ipAllowlist"))];
      if (list.length > 200) throw badRequest("Use at most 200 entries", "VALIDATION_FAILED", { field: "ipAllowlist" });
      const invalid = list.filter((c) => !isValidCidr(c));
      if (invalid.length) throw badRequest(`Not a valid IP address or CIDR range: ${invalid.join(", ")}`, "INVALID_CIDR", { invalid });
      if (list.length > 0 && !ipMatches(MOCK_IP, list))
        throw new MockHttpError(409, "IP_ALLOWLIST_WOULD_LOCK_OUT", `This allowlist does not include your current IP address (${MOCK_IP}), so saving it would lock you out. Add it first.`, {
          currentIp: MOCK_IP,
        });
      return writeSettings(ctx, { ipAllowlist: list }, "IP allowlist");
    },
    { permission: "security:manage" },
  );

  r.org.put(
    "/security/domains",
    (ctx) => {
      const domains = [...new Set(stringList(ctx.body.allowedDomains, "allowedDomains").map((d) => d.toLowerCase().replace(/^@/, "")))];
      const bad = domains.filter((d) => !DOMAIN_PATTERN.test(d));
      if (bad.length) throw badRequest(`each domain must look like acme.com (${bad.join(", ")})`, "VALIDATION_FAILED", { field: "allowedDomains" });
      if (domains.length > 100) throw badRequest("Use at most 100 domains", "VALIDATION_FAILED", { field: "allowedDomains" });
      return writeSettings(ctx, { allowedDomains: domains }, "allowed domains");
    },
    { permission: "security:manage" },
  );

  r.org.put(
    "/security/sso",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      if (b.protocol === "saml") throw badRequest("SAML single sign-on is not available yet. Use OpenID Connect (OIDC).", "SSO_PROTOCOL_NOT_SUPPORTED");
      const issuer = String(b.issuer ?? "").trim();
      const clientId = String(b.clientId ?? "").trim();
      if (!/^https:\/\/[^\s]+$/.test(issuer)) throw badRequest("issuer must be an https:// URL", "VALIDATION_FAILED", { field: "issuer" });
      if (!clientId || /\s/.test(clientId)) throw badRequest("clientId must not contain spaces", "VALIDATION_FAILED", { field: "clientId" });
      const current = securitySettings(ctx.db, ctx.organizationId);
      const secret = typeof b.clientSecret === "string" ? b.clientSecret.trim() : "";
      if (!secret && !current.ssoClientSecretSet) throw badRequest("Enter the client secret from your identity provider", "SSO_CLIENT_SECRET_REQUIRED");
      const enabled = b.enabled === undefined ? true : !!b.enabled;
      if (b.enforced && !enabled) throw badRequest("SSO must be enabled to enforce it", "SSO_NOT_ENABLED");
      const discovery = discoverOidc(issuer);
      const methods = new Set<LoginMethod>(current.allowedLoginMethods);
      if (enabled) methods.add("sso");
      else methods.delete("sso");
      const settings = writeSettings(
        ctx,
        {
          ssoProtocol: "oidc",
          ssoIssuer: discovery.issuer,
          ssoClientId: clientId,
          ssoClientSecretSet: current.ssoClientSecretSet || !!secret,
          ssoMetadataUrl: discovery.discoveryUrl,
          ssoEnabled: enabled,
          ssoAutoProvision: b.autoProvision === undefined ? current.ssoAutoProvision : !!b.autoProvision,
          ssoEnforced: enabled && (b.enforced === undefined ? current.ssoEnforced : !!b.enforced),
          allowedLoginMethods: methods.size ? [...methods] : ["password"],
        },
        "SSO",
      );
      return { settings, discovery };
    },
    { permission: "security:manage" },
  );

  r.org.post(
    "/security/sso/test",
    (ctx) => {
      const s = securitySettings(ctx.db, ctx.organizationId);
      if (!s.ssoIssuer) throw badRequest("SSO is not configured", "SSO_NOT_CONFIGURED");
      return discoverOidc(s.ssoIssuer);
    },
    { permission: "security:manage" },
  );

  r.org.delete(
    "/security/sso",
    (ctx) => {
      const s = securitySettings(ctx.db, ctx.organizationId);
      const methods = s.allowedLoginMethods.filter((m) => m !== "sso");
      return writeSettings(
        ctx,
        {
          ssoEnabled: false,
          ssoEnforced: false,
          ssoProtocol: null,
          ssoIssuer: null,
          ssoClientId: null,
          ssoClientSecretSet: false,
          ssoMetadataUrl: null,
          ssoAutoProvision: false,
          allowedLoginMethods: methods.length ? methods : ["password"],
        },
        "SSO",
      );
    },
    { permission: "security:manage" },
  );

  /* blocked IPs */
  r.org.get(
    "/security/blocked-ips",
    (ctx): { items: BlockedIp[] } => ({
      items: blockedIps(ctx.db)
        .filter((b) => b.organizationId === ctx.organizationId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((b) => ({ ...blockedView(b), createdBy: userSummary(ctx.db, b.createdById), active: !b.expiresAt || Date.parse(b.expiresAt) > Date.now() })),
    }),
    { permission: "security:read" },
  );

  r.org.post(
    "/security/blocked-ips",
    (ctx) => {
      const raw = String(ctx.body.cidr ?? "").trim();
      if (!isValidCidr(raw)) throw badRequest(`Not a valid IP address or CIDR range: ${raw}`, "INVALID_CIDR");
      const cidr = canonicalCidr(raw);
      if (ipMatches(MOCK_IP, [cidr]))
        throw new MockHttpError(409, "IP_BLOCK_WOULD_LOCK_OUT", `Blocking ${cidr} would block your own IP address (${MOCK_IP})`, { currentIp: MOCK_IP });
      const reason = typeof ctx.body.reason === "string" && ctx.body.reason.trim() ? ctx.body.reason.trim().slice(0, 200) : null;
      let expiresAt: string | null = null;
      if (ctx.body.expiresAt) {
        const t = Date.parse(String(ctx.body.expiresAt));
        if (Number.isNaN(t) || t <= Date.now()) throw badRequest("expiresAt must be in the future", "VALIDATION_FAILED", { field: "expiresAt" });
        expiresAt = new Date(t).toISOString();
      }
      const rows = blockedIps(ctx.db);
      if (rows.some((b) => b.organizationId === ctx.organizationId && b.cidr === cidr)) throw conflict(`${cidr} is already blocked`, "IP_ALREADY_BLOCKED");
      const row: BlockedIpRow = { id: uid("bip"), organizationId: ctx.organizationId, cidr, reason, expiresAt, createdById: ctx.user.id, createdAt: nowIso() };
      rows.unshift(row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "BlockedIp", entityId: row.id, newValue: blockedView(row) });
      logActivity(ctx, { category: "SECURITY", action: "security.ip_blocked", description: `Blocked ${cidr}`, target: { type: "blocked_ip", id: row.id }, metadata: { cidr, reason } });
      dispatchWebhookEvent(ctx, "security.ip_blocked", { id: row.id, cidr });
      return blockedView(row);
    },
    { permission: "security:manage" },
  );

  r.org.delete(
    "/security/blocked-ips/:id",
    (ctx) => {
      const rows = blockedIps(ctx.db);
      const i = rows.findIndex((b) => b.id === ctx.params.id && b.organizationId === ctx.organizationId);
      if (i < 0) throw notFound("Blocked IP", "BLOCKED_IP_NOT_FOUND");
      const [row] = rows.splice(i, 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "BlockedIp", entityId: row!.id, oldValue: blockedView(row!) });
      logActivity(ctx, { category: "SECURITY", action: "security.ip_unblocked", description: `Unblocked ${row!.cidr}`, target: { type: "blocked_ip", id: row!.id }, metadata: { cidr: row!.cidr } });
      dispatchWebhookEvent(ctx, "security.ip_unblocked", { id: row!.id, cidr: row!.cidr });
      return { success: true };
    },
    { permission: "security:manage" },
  );

  /* sessions */
  r.org.get(
    "/security/sessions",
    (ctx) => {
      const ids = memberIds(ctx, qs.str(ctx.query, "userId"));
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = sessionRows(ctx.db).filter(
        (s) => ids.has(s.userId) && isActiveSession(s) && (!search || (s.ip ?? "").includes(search) || (s.userAgent ?? "").toLowerCase().includes(search)),
      );
      const page = paginate(rows, { ...ctx.query, sort: "lastUsedAt", order: "desc" }, { sorters: { lastUsedAt: (s) => s.lastUsedAt } });
      return { ...page, items: page.items.map((s) => memberSessionView(ctx.db, s, ctx.session?.id)) };
    },
    { permission: "security:read" },
  );

  r.org.delete(
    "/security/sessions/:id",
    (ctx) => {
      const s = sessionRows(ctx.db).find((x) => x.id === ctx.params.id);
      if (!s || s.revokedAt) throw notFound("Session", "SESSION_NOT_FOUND");
      if (!ctx.db.memberships.some((m) => m.organizationId === ctx.organizationId && m.userId === s.userId)) throw notFound("Session", "SESSION_NOT_FOUND");
      assertCanManage(ctx, s.userId);
      const target = userSummary(ctx.db, s.userId);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Session", entityId: s.id, oldValue: { revoked: false, userId: s.userId }, newValue: { revoked: true, userId: s.userId } });
      logActivity(ctx, {
        category: "SECURITY",
        action: "security.session_revoked",
        description: `Signed out a session of ${target?.email ?? "a member"}`,
        target: { type: "user", id: s.userId },
        metadata: { sessionId: s.id, device: browserName(s.userAgent) },
      });
      revokeSessions([s], ctx.session?.id);
      return { success: true };
    },
    { permission: "security:manage" },
  );

  r.org.post(
    "/security/sessions/revoke-all",
    (ctx) => {
      const userId = String(ctx.body.userId ?? "");
      const member = ctx.db.memberships.find((m) => m.organizationId === ctx.organizationId && m.userId === userId);
      if (!member) throw notFound("Member", "MEMBER_NOT_FOUND");
      assertCanManage(ctx, userId);
      const keep = userId === ctx.user.id ? ctx.session?.id : undefined;
      const rows = sessionRows(ctx.db).filter((s) => s.userId === userId && isActiveSession(s) && s.id !== keep);
      const revokedCount = revokeSessions(rows, ctx.session?.id);
      const target = userSummary(ctx.db, userId);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "UserSessions", entityId: userId, oldValue: { activeSessionsRevoked: 0 }, newValue: { activeSessionsRevoked: revokedCount } });
      logActivity(ctx, {
        category: "SECURITY",
        action: "security.session_revoked",
        description: `Signed ${target?.email ?? "a member"} out of ${revokedCount} session${revokedCount === 1 ? "" : "s"}`,
        target: { type: "user", id: userId },
        metadata: { count: revokedCount },
      });
      return { revokedCount };
    },
    { permission: "security:manage" },
  );

  /* login history */
  r.org.get(
    "/security/login-history",
    (ctx) => {
      const ids = memberIds(ctx, qs.str(ctx.query, "userId"));
      const status = qs.str(ctx.query, "status");
      const actions = status === "success" ? ["auth.login"] : status === "failed" ? ["auth.login_failed"] : ["auth.login", "auth.login_failed"];
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = ctx.db.activity.filter(
        (a) =>
          actions.includes(a.action) &&
          !!a.userId &&
          ids.has(a.userId) &&
          (!search || (a.ip ?? "").includes(search) || (a.actor.label ?? "").toLowerCase().includes(search)),
      );
      const page = paginate(rows, { ...ctx.query, sort: "createdAt", order: "desc" }, { sorters: { createdAt: (a) => a.createdAt } });
      return {
        ...page,
        items: page.items.map((a): LoginEvent => {
          const meta = (a.metadata ?? {}) as Record<string, unknown>;
          const ua = parseUserAgent(a.userAgent);
          return {
            id: a.id,
            user: userSummary(ctx.db, a.userId),
            email: a.actor.label ?? null,
            success: a.action === "auth.login",
            method: typeof meta.method === "string" ? meta.method : null,
            reason: typeof meta.reason === "string" ? meta.reason : null,
            ip: a.ip ?? null,
            deviceLabel: ua.label,
            device: ua.device,
            createdAt: a.createdAt,
          };
        }),
      };
    },
    { permission: "security:read" },
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

type DeviceKey = keyof typeof accountData.devices;
export const deviceUa = (key: string) => accountData.devices[key as DeviceKey] ?? null;

/** An account-level AUTH activity row (sign-in or failed sign-in). */
export function authActivity(
  db: MockDb,
  account: AccountRow,
  e: { action: "auth.login" | "auth.login_failed"; createdAt: string; ip: string; userAgent: string | null; metadata: Record<string, unknown> },
) {
  db.activity.push({
    id: uid("act"),
    organizationId: null,
    userId: account.id,
    category: "AUTH",
    action: e.action,
    description: e.action === "auth.login" ? "signed in with password" : `failed to sign in (${String(e.metadata.reason ?? "invalid credentials")})`,
    actor: { type: "user", user: { id: account.id, name: account.name, email: account.email, avatarUrl: account.avatarUrl }, apiKeyId: null, label: account.email },
    target: null,
    ip: e.ip,
    userAgent: e.userAgent,
    browser: browserName(e.userAgent),
    scope: "account",
    metadata: e.metadata,
    createdAt: e.createdAt,
  });
}

function seed(db: MockDb) {
  const { updatedDaysAgo, ...settings } = data.demoSettings;
  Object.assign(securitySettings(db, DEMO_ORG_ID), structuredClone(settings), { updatedAt: daysAgo(updatedDaysAgo) });

  blockedIps(db).push(
    ...data.blockedIps.map((b, i) => ({
      id: `bip_seed_${i + 1}`,
      organizationId: DEMO_ORG_ID,
      cidr: b.cidr,
      reason: b.reason,
      expiresAt: b.expiresInDays === null ? null : daysFromNow(b.expiresInDays),
      createdById: b.createdBy,
      createdAt: daysAgo(b.daysAgo, 2),
    })),
  );

  // Other members' devices, each with the sign-in that started it.
  const sessions = sessionRows(db);
  data.memberSessions.forEach((t, i) => {
    const account = db.accounts.find((a) => a.id === t.userId);
    if (!account) return;
    const place = accountData.places[t.place]!;
    const ua = deviceUa(t.device);
    const createdAt = daysAgo(t.createdDaysAgo, i % 5);
    sessions.push({
      id: `ses_seed_m${i + 1}`,
      userId: t.userId,
      userAgent: ua,
      ip: place.ip,
      location: place.location,
      rememberMe: t.rememberMe,
      createdAt,
      lastUsedAt: minutesAgo(t.lastUsedMinutesAgo),
      expiresAt: daysFromNow(t.rememberMe ? 30 - t.createdDaysAgo : 1),
      revokedAt: null,
    });
    authActivity(db, account, { action: "auth.login", createdAt, ip: place.ip, userAgent: ua, metadata: { method: i % 4 === 1 ? "google" : "password", rememberMe: t.rememberMe } });
  });

  data.failedLogins.forEach((f) => {
    const account = db.accounts.find((a) => a.id === f.userId);
    if (!account) return;
    authActivity(db, account, { action: "auth.login_failed", createdAt: daysAgo(f.daysAgo, f.hours), ip: f.ip, userAgent: deviceUa(f.device), metadata: { reason: f.reason, method: "password" } });
  });
  db.activity.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const mockModule: MockModule = { name: "security", seed, routes };

export { mockModule as module };
