import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { beforeEach, describe, expect, it } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { AccountSecurity, MfaSetup } from "@/features/authentication/account/models/types";
import type { BlockedIp, LoginEvent, MemberSession, SecurityScore, SecuritySettings } from "@/features/foundation/security/models/types";
import type { ApiKey, ApiKeyUsage, ApiKeyWithSecret, ScopeGroup } from "@/features/developer/apikeys/models/types";
import type { Webhook, WebhookDelivery, WebhookDeliveryDetail, WebhookDetail, WebhookEventCatalog, WebhookWithSecret } from "@/features/developer/webhooks/models/types";
import type { ApiLogRow, DeveloperOverview, OAuthApp, OAuthAppWithSecret } from "@/features/developer/models/types";
import type { IntegrationProvider, ReconnectResult } from "@/features/foundation/integrations/models/types";
import type { MeResponse, Session } from "@/services/api/types";
import type { ActivityRow, AuditRow } from "@/services/mock/core/tables";
import { getDb } from "@/services/mock/db";
import { call, failure, ORG, signInAs } from "./helpers";

const lastActivity = () => getDb().activity[0] as ActivityRow;
const lastAudit = () => getDb().audit[0] as AuditRow;

describe("account security", () => {
  beforeEach(() => signInAs("admin"));

  it("reports 2FA, password age and the strictest org policy", async () => {
    const s = await call<AccountSecurity>("GET", "/auth/security");
    expect(s.mfa.enabled).toBe(false);
    expect(s.hasPassword).toBe(true);
    expect(s.policy.passwordMinLength).toBe(12);
    expect(s.policy.passwordExpiryDays).toBe(180);
  });

  it("lists my sessions with the current one first and revokes others", async () => {
    const { sessions } = await call<{ sessions: Session[] }>("GET", "/auth/sessions");
    expect(sessions.length).toBeGreaterThanOrEqual(3);
    expect(sessions[0]!.current).toBe(true);
    const other = sessions.find((s) => !s.current)!;
    expect(await call("DELETE", `/auth/sessions/${other.id}`)).toEqual({ success: true, current: false });
    const { revokedCount } = await call<{ revokedCount: number }>("POST", "/auth/sessions/revoke-others");
    expect(revokedCount).toBe(sessions.length - 2);
    expect((await call<{ sessions: Session[] }>("GET", "/auth/sessions")).sessions).toHaveLength(1);
  });

  it("revoking the current session signs me out", async () => {
    const { sessions } = await call<{ sessions: Session[] }>("GET", "/auth/sessions");
    const current = sessions.find((s) => s.current)!;
    expect(await call("DELETE", `/auth/sessions/${current.id}`)).toEqual({ success: true, current: true });
    expect((await failure(call("GET", "/auth/me"))).status).toBe(401);
  });

  it("changes the password after checking the current one", async () => {
    expect((await failure(call("POST", "/auth/password", { currentPassword: "nope", newPassword: "Brand-New-Pass#2026" }))).code).toBe("INVALID_CURRENT_PASSWORD");
    expect((await failure(call("POST", "/auth/password", { currentPassword: DEMO_PASSWORD!, newPassword: "Short#1a" }))).code).toBe("WEAK_PASSWORD");
    const r = await call<{ success: boolean; revokedSessions: number }>("POST", "/auth/password", { currentPassword: DEMO_PASSWORD!, newPassword: "Brand-New-Pass#2026" });
    expect(r.success).toBe(true);
    expect(r.revokedSessions).toBeGreaterThan(0);
    expect(getDb().accounts.find((a) => a.email === "admin@waivenexa.ai")!.password).toBe("Brand-New-Pass#2026");
    expect(lastActivity().action).toBe("auth.password_changed");
  });

  it("enrols, regenerates codes and turns off 2FA", async () => {
    const setup = await call<MfaSetup>("POST", "/auth/mfa/setup");
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    expect((await call<AccountSecurity>("GET", "/auth/security")).mfa.pendingSetup).toBe(true);
    expect((await failure(call("POST", "/auth/mfa/enable", { code: "000000" }))).code).toBe("MFA_CODE_INVALID");
    const enabled = await call<{ enabled: true; recoveryCodes: string[] }>("POST", "/auth/mfa/enable", { code: "123456" });
    expect(enabled.recoveryCodes).toHaveLength(10);
    expect((await call<MeResponse>("GET", "/auth/me")).user.mfaEnabled).toBe(true);
    const regen = await call<{ recoveryCodes: string[] }>("POST", "/auth/mfa/recovery-codes", { code: "123456" });
    expect(regen.recoveryCodes[0]).not.toBe(enabled.recoveryCodes[0]);
    expect((await failure(call("POST", "/auth/mfa/disable", { password: "wrong" }))).code).toBe("MFA_VERIFICATION_FAILED");
    await call("POST", "/auth/mfa/disable", { recoveryCode: regen.recoveryCodes[0] });
    expect((await call<AccountSecurity>("GET", "/auth/security")).mfa.enabled).toBe(false);
  });
});

describe("security", () => {
  beforeEach(() => signInAs("admin"));

  it("serves settings, score, blocked IPs, sessions and login history", async () => {
    const s = await call<SecuritySettings>("GET", `${ORG}/security/settings`);
    expect(s.passwordMinLength).toBe(12);
    expect(s.currentIp).toBeTruthy();
    const score = await call<SecurityScore>("GET", `${ORG}/security/score`);
    expect(score.factors).toHaveLength(7);
    expect(score.factors.find((f) => f.key === "stale_api_keys")!.passed).toBe(false);
    const blocked = await call<{ items: BlockedIp[] }>("GET", `${ORG}/security/blocked-ips`);
    expect(blocked.items.length).toBe(5);
    expect(blocked.items.some((b) => !b.active)).toBe(true);
    const sessions = await call<Paginated<MemberSession>>("GET", `${ORG}/security/sessions?page=1&pageSize=10`);
    expect(sessions.total).toBeGreaterThan(20);
    expect(sessions.items.some((x) => / on /.test(x.deviceLabel))).toBe(true);
    const mine = await call<Paginated<MemberSession>>("GET", `${ORG}/security/sessions?userId=usr_vikram`);
    expect(mine.items.every((x) => x.user?.id === "usr_vikram")).toBe(true);
    const failed = await call<Paginated<LoginEvent>>("GET", `${ORG}/security/login-history?status=failed`);
    expect(failed.total).toBeGreaterThan(5);
    expect(failed.items.every((e) => !e.success && e.reason)).toBe(true);
    const all = await call<Paginated<LoginEvent>>("GET", `${ORG}/security/login-history?search=185.220`);
    expect(all.items.length).toBeGreaterThan(0);
  });

  it("updates policies with validation and audit", async () => {
    expect((await failure(call("PATCH", `${ORG}/security/authentication`, { require2fa: true }))).code).toBe("MFA_REQUIRED_FOR_REQUESTER");
    expect((await failure(call("PATCH", `${ORG}/security/authentication`, { passwordMinLength: 4 }))).status).toBe(400);
    const s = await call<SecuritySettings>("PATCH", `${ORG}/security/authentication`, { passwordMinLength: 14, sessionTimeoutMinutes: 60 });
    expect(s.passwordMinLength).toBe(14);
    expect(lastAudit().changedFields).toContain("sessionTimeoutMinutes");
    expect((await failure(call("PUT", `${ORG}/security/ip-allowlist`, { ipAllowlist: ["10.0.0.0/8"] }))).code).toBe("IP_ALLOWLIST_WOULD_LOCK_OUT");
    expect((await failure(call("PUT", `${ORG}/security/ip-allowlist`, { ipAllowlist: ["nope"] }))).code).toBe("INVALID_CIDR");
    expect((await call<SecuritySettings>("PUT", `${ORG}/security/ip-allowlist`, { ipAllowlist: ["203.0.113.0/24"] })).ipAllowlist).toEqual(["203.0.113.0/24"]);
    expect((await call<SecuritySettings>("PUT", `${ORG}/security/domains`, { allowedDomains: ["Acme.com"] })).allowedDomains).toEqual(["acme.com"]);
  });

  it("configures, tests and removes SSO", async () => {
    expect((await failure(call("PUT", `${ORG}/security/sso`, { protocol: "oidc", issuer: "https://acme.okta.com", clientId: "abc", enabled: true, autoProvision: false }))).code).toBe(
      "SSO_CLIENT_SECRET_REQUIRED",
    );
    const r = await call<{ settings: SecuritySettings }>("PUT", `${ORG}/security/sso`, { protocol: "oidc", issuer: "https://acme.okta.com", clientId: "abc", clientSecret: "s3cret", enabled: true, autoProvision: true });
    expect(r.settings.ssoEnabled).toBe(true);
    expect(r.settings.ssoClientSecretSet).toBe(true);
    expect(r.settings.allowedLoginMethods).toContain("sso");
    expect((await call<{ discoveryUrl: string }>("POST", `${ORG}/security/sso/test`)).discoveryUrl).toContain("/.well-known/openid-configuration");
    const removed = await call<SecuritySettings>("DELETE", `${ORG}/security/sso`);
    expect(removed.ssoEnabled).toBe(false);
    expect(removed.allowedLoginMethods).not.toContain("sso");
  });

  it("blocks / unblocks IPs and revokes member sessions", async () => {
    const b = await call<BlockedIp>("POST", `${ORG}/security/blocked-ips`, { cidr: "8.8.8.0/24", reason: "test" });
    expect(lastActivity().action).toBe("security.ip_blocked");
    expect((await failure(call("POST", `${ORG}/security/blocked-ips`, { cidr: "8.8.8.0/24" }))).code).toBe("IP_ALREADY_BLOCKED");
    expect((await failure(call("POST", `${ORG}/security/blocked-ips`, { cidr: "203.0.113.24" }))).code).toBe("IP_BLOCK_WOULD_LOCK_OUT");
    await call("DELETE", `${ORG}/security/blocked-ips/${b.id}`);
    const before = await call<Paginated<MemberSession>>("GET", `${ORG}/security/sessions?userId=usr_vikram`);
    await call("DELETE", `${ORG}/security/sessions/${before.items[0]!.id}`);
    const { revokedCount } = await call<{ revokedCount: number }>("POST", `${ORG}/security/sessions/revoke-all`, { userId: "usr_vikram" });
    expect(revokedCount).toBe(before.total - 1);
    // Admins cannot sign out the owner.
    expect((await failure(call("POST", `${ORG}/security/sessions/revoke-all`, { userId: "usr_aarav" }))).code).toBe("CANNOT_MANAGE_HIGHER_ROLE");
  });

  it("denies employees", async () => {
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/security/settings`))).status).toBe(403);
  });
});

describe("api keys", () => {
  beforeEach(() => signInAs("admin"));

  it("lists, filters, sorts and shows usage", async () => {
    const page = await call<Paginated<ApiKey>>("GET", `${ORG}/api-keys?page=1&pageSize=25&sort=createdAt&order=desc`);
    expect(page.total).toBe(6);
    expect(page.items.every((k) => k.kind === "ORGANIZATION")).toBe(true);
    expect((await call<Paginated<ApiKey>>("GET", `${ORG}/api-keys?status=revoked`)).items.map((k) => k.name)).toEqual(["Legacy Zapier zap"]);
    expect((await call<Paginated<ApiKey>>("GET", `${ORG}/api-keys?status=expired`)).total).toBe(1);
    expect((await call<Paginated<ApiKey>>("GET", `${ORG}/api-keys?search=crm`)).total).toBe(1);
    const byUsage = await call<Paginated<ApiKey>>("GET", `${ORG}/api-keys?sort=usageCount&order=desc`);
    expect(byUsage.items[0]!.name).toBe("Production backend");
    const detail = await call<ApiKey>("GET", `${ORG}/api-keys/key_prod_backend`);
    expect(detail.createdBy?.id).toBe("usr_priya");
    const usage = await call<ApiKeyUsage>("GET", `${ORG}/api-keys/key_prod_backend/usage`);
    expect(usage.daily).toHaveLength(30);
    expect(usage.totals.requests).toBeGreaterThan(10_000);
    expect(usage.recent.length).toBe(20);
    expect((await call<ScopeGroup[]>("GET", `${ORG}/api-keys/scopes`)).length).toBeGreaterThan(5);
  });

  it("creates (secret once), updates, regenerates, revokes and deletes", async () => {
    const created = await call<ApiKeyWithSecret>("POST", `${ORG}/api-keys`, { name: "Zapier", scopes: ["member:read"], expiresAt: null });
    expect(created.key).toMatch(/^wnk_[A-Za-z0-9_-]{43}$/);
    expect(created.apiKey.prefix).toBe(created.key.slice(0, 12));
    expect(JSON.stringify(getDb().apiKeys)).not.toContain(created.key);
    expect(lastActivity().action).toBe("apikey.created");
    const id = created.apiKey.id;
    expect((await call<ApiKey>("PATCH", `${ORG}/api-keys/${id}`, { name: "Zapier prod" })).name).toBe("Zapier prod");
    expect((await failure(call("PATCH", `${ORG}/api-keys/${id}`, { expiresAt: "2001-01-01T00:00:00Z" }))).code).toBe("EXPIRY_IN_PAST");
    expect((await failure(call("POST", `${ORG}/api-keys`, { name: "Bad", scopes: ["nope:x"] }))).code).toBe("SCOPE_UNKNOWN");
    expect((await failure(call("POST", `${ORG}/api-keys`, { name: "Too much", scopes: ["billing:manage"] }))).code).toBe("SCOPE_NOT_GRANTABLE");
    const regen = await call<ApiKeyWithSecret>("POST", `${ORG}/api-keys/${id}/regenerate`);
    expect(regen.key).not.toBe(created.key);
    expect((await call<ApiKey>("POST", `${ORG}/api-keys/${id}/revoke`)).status).toBe("REVOKED");
    expect((await failure(call("PATCH", `${ORG}/api-keys/${id}`, { name: "x2" }))).code).toBe("API_KEY_REVOKED");
    await call("DELETE", `${ORG}/api-keys/${id}`);
    expect((await failure(call("GET", `${ORG}/api-keys/${id}`))).code).toBe("API_KEY_NOT_FOUND");
  });

  it("denies employees", async () => {
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/api-keys`))).status).toBe(403);
  });
});

describe("webhooks", () => {
  beforeEach(() => signInAs("admin"));

  it("lists endpoints, events and deliveries", async () => {
    const page = await call<Paginated<Webhook>>("GET", `${ORG}/webhooks?sort=createdAt&order=desc`);
    expect(page.total).toBe(5);
    expect((await call<Paginated<Webhook>>("GET", `${ORG}/webhooks?status=PAUSED`)).total).toBe(1);
    const events = await call<WebhookEventCatalog>("GET", `${ORG}/webhooks/events`);
    expect(events.groups.flatMap((g) => g.events).some((e) => e.type === "user.invited")).toBe(true);
    const detail = await call<WebhookDetail>("GET", `${ORG}/webhooks/whk_analytics`);
    expect(detail.stats.succeeded).toBeGreaterThan(0);
    const legacy = await call<WebhookDetail>("GET", `${ORG}/webhooks/whk_legacy_erp`);
    expect(legacy.consecutiveFailures).toBeGreaterThan(5);
    const dels = await call<Paginated<WebhookDelivery>>("GET", `${ORG}/webhooks/deliveries?page=1&pageSize=10`);
    expect(dels.total).toBeGreaterThan(50);
    const failed = await call<Paginated<WebhookDelivery>>("GET", `${ORG}/webhooks/deliveries?status=FAILED`);
    expect(failed.items.every((d) => d.status === "FAILED")).toBe(true);
    const scoped = await call<Paginated<WebhookDelivery>>("GET", `${ORG}/webhooks/deliveries?webhookId=whk_crm`);
    expect(scoped.items.every((d) => d.webhookId === "whk_crm")).toBe(true);
    expect((await call<Paginated<WebhookDelivery>>("GET", `${ORG}/webhooks/whk_crm/deliveries`)).total).toBe(scoped.total);
    const one = await call<WebhookDeliveryDetail>("GET", `${ORG}/webhooks/deliveries/${dels.items[0]!.id}`);
    expect(one.request.headers["X-WaiveNexa-Event"]).toBe(one.event);
  });

  it("creates, tests, rotates, redelivers, pauses and deletes", async () => {
    const created = await call<WebhookWithSecret>("POST", `${ORG}/webhooks`, { url: "https://hooks.acme.io/wn", events: ["apikey.created"] });
    expect(created.secret).toMatch(/^whsec_/);
    expect((await failure(call("POST", `${ORG}/webhooks`, { url: "http://localhost:4000/x", events: ["*"] }))).status).toBe(400);
    expect((await failure(call("POST", `${ORG}/webhooks`, { url: "https://a.io", events: ["nope.event"] }))).code).toBe("WEBHOOK_EVENT_UNKNOWN");
    const id = created.webhook.id;
    // Creating an API key fans out to the subscribed endpoint.
    await call("POST", `${ORG}/api-keys`, { name: "Hooked", scopes: [] });
    const dels = await call<Paginated<WebhookDelivery>>("GET", `${ORG}/webhooks/deliveries?webhookId=${id}`);
    expect(dels.items.map((d) => d.event)).toEqual(["apikey.created"]);
    const test = await call<WebhookDeliveryDetail>("POST", `${ORG}/webhooks/${id}/test`, { data: { hello: "world" } });
    expect(test.status).toBe("SUCCEEDED");
    expect((test.payload as { data: Record<string, unknown> }).data.hello).toBe("world");
    const again = await call<WebhookDeliveryDetail>("POST", `${ORG}/webhooks/deliveries/${test.id}/redeliver`);
    expect(again.eventId).toBe(test.eventId);
    const rotated = await call<WebhookWithSecret>("POST", `${ORG}/webhooks/${id}/rotate-secret`);
    expect(rotated.webhook.secretPrefix).toBe(rotated.secret.slice(0, 12));
    expect((await call<Webhook>("PATCH", `${ORG}/webhooks/${id}`, { status: "PAUSED" })).status).toBe("PAUSED");
    const down = await call<WebhookWithSecret>("POST", `${ORG}/webhooks`, { url: "https://down.example.org/hook", events: ["*"] });
    expect((await call<WebhookDeliveryDetail>("POST", `${ORG}/webhooks/${down.webhook.id}/test`)).status).toBe("FAILED");
    await call("DELETE", `${ORG}/webhooks/${id}`);
    expect((await failure(call("GET", `${ORG}/webhooks/${id}`))).code).toBe("WEBHOOK_NOT_FOUND");
  });

  it("lets managers read but not create", async () => {
    signInAs("manager");
    expect((await call<Paginated<Webhook>>("GET", `${ORG}/webhooks`)).total).toBe(5);
    expect((await failure(call("POST", `${ORG}/webhooks`, { url: "https://a.io", events: ["*"] }))).status).toBe(403);
  });
});

describe("developer", () => {
  beforeEach(() => signInAs("admin"));

  it("serves overview and filtered logs", async () => {
    const o = await call<DeveloperOverview>("GET", `${ORG}/developer/overview`);
    expect(o.counts.apiKeys).toBe(4);
    expect(o.counts.personalTokens).toBe(2);
    expect(o.counts.oauthApps).toBe(3);
    expect(o.counts.webhooks).toBe(5);
    expect(o.counts.requests24h).toBeGreaterThan(0);
    const logs = await call<Paginated<ApiLogRow>>("GET", `${ORG}/developer/logs?page=1&pageSize=25`);
    expect(logs.total).toBeGreaterThan(200);
    expect(logs.items[0]!.apiKey).not.toBeNull();
    const gets = await call<Paginated<ApiLogRow>>("GET", `${ORG}/developer/logs?method=GET&statusClass=4xx`);
    expect(gets.items.every((r) => r.method === "GET" && r.statusCode >= 400 && r.statusCode < 500)).toBe(true);
    const byKey = await call<Paginated<ApiLogRow>>("GET", `${ORG}/developer/logs?apiKeyId=key_crm_sync`);
    expect(byKey.items.every((r) => r.apiKey?.id === "key_crm_sync")).toBe(true);
    expect((await call<Paginated<ApiLogRow>>("GET", `${ORG}/developer/logs?search=/teams`)).items.every((r) => r.path.includes("/teams"))).toBe(true);
  });

  it("manages OAuth apps", async () => {
    expect((await call<OAuthApp[]>("GET", `${ORG}/developer/oauth-apps`)).length).toBe(3);
    expect((await failure(call("POST", `${ORG}/developer/oauth-apps`, { name: "Bad", redirectUris: ["http://evil.com/cb"], scopes: [] }))).code).toBe("REDIRECT_URI_INVALID");
    const created = await call<OAuthAppWithSecret>("POST", `${ORG}/developer/oauth-apps`, { name: "Partner app", redirectUris: ["https://partner.io/cb"], scopes: ["member:read"] });
    expect(created.clientSecret).toMatch(/^wncs_/);
    expect(created.app.clientId).toMatch(/^wnc_[0-9a-f]{32}$/);
    const id = created.app.id;
    expect((await call<OAuthApp>("GET", `${ORG}/developer/oauth-apps/${id}`)).name).toBe("Partner app");
    expect((await call<OAuthApp>("PATCH", `${ORG}/developer/oauth-apps/${id}`, { homepageUrl: "https://partner.io" })).homepageUrl).toBe("https://partner.io/");
    const rotated = await call<OAuthAppWithSecret>("POST", `${ORG}/developer/oauth-apps/${id}/rotate-secret`);
    expect(rotated.clientSecret).not.toBe(created.clientSecret);
    await call("DELETE", `${ORG}/developer/oauth-apps/${id}`);
    expect((await failure(call("GET", `${ORG}/developer/oauth-apps/${id}`))).code).toBe("OAUTH_APP_NOT_FOUND");
  });

  it("manages my personal access tokens only", async () => {
    const mine = await call<Paginated<ApiKey>>("GET", `${ORG}/developer/tokens?sort=createdAt&order=desc`);
    expect(mine.total).toBe(3);
    expect(mine.items.every((t) => t.kind === "PERSONAL")).toBe(true);
    expect((await call<ScopeGroup[]>("GET", `${ORG}/developer/tokens/scopes`)).length).toBeGreaterThan(0);
    expect((await failure(call("POST", `${ORG}/developer/tokens`, { name: "No scopes", scopes: [] }))).status).toBe(400);
    const t = await call<ApiKeyWithSecret>("POST", `${ORG}/developer/tokens`, { name: "Laptop", scopes: ["member:read"] });
    expect((await call<ApiKey>("POST", `${ORG}/developer/tokens/${t.apiKey.id}/revoke`)).status).toBe("REVOKED");
    await call("DELETE", `${ORG}/developer/tokens/${t.apiKey.id}`);
    // Someone else's token is invisible.
    expect((await failure(call("POST", `${ORG}/developer/tokens/pat_aarav_scripts/revoke`))).code).toBe("TOKEN_NOT_FOUND");
  });

  it("denies employees", async () => {
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/developer/overview`))).status).toBe(403);
  });
});

describe("integrations", () => {
  beforeEach(() => signInAs("admin"));

  it("lists the catalog with connection status", async () => {
    const all = await call<IntegrationProvider[]>("GET", `${ORG}/integrations`);
    const keys = all.map((p) => p.key);
    for (const k of ["google", "microsoft", "slack", "microsoft-teams", "meta", "whatsapp", "twilio", "stripe", "razorpay", "webhook", "rest-api"]) expect(keys).toContain(k);
    expect(all.filter((p) => p.connection?.status === "CONNECTED").length).toBe(6);
    expect(all.filter((p) => p.connection?.status === "ERROR").length).toBe(2);
    expect((await call<IntegrationProvider[]>("GET", `${ORG}/integrations?category=Payments`)).map((p) => p.key)).toEqual(["stripe", "razorpay"]);
    expect((await call<IntegrationProvider[]>("GET", `${ORG}/integrations?search=crm`)).length).toBeGreaterThanOrEqual(3);
    const stripe = await call<IntegrationProvider>("GET", `${ORG}/integrations/stripe`);
    expect(stripe.connection?.credentialHints.secretKey).toContain("••••");
    expect((await failure(call("GET", `${ORG}/integrations/nope`))).code).toBe("INTEGRATION_NOT_FOUND");
  });

  it("connects, tests, reconnects and disconnects", async () => {
    const bad = await failure(call("POST", `${ORG}/integrations/twilio/connect`, { fields: { accountSid: "nope", authToken: "x" } }));
    expect(bad.code).toBe("INTEGRATION_INVALID_FIELDS");
    expect((await failure(call("POST", `${ORG}/integrations/stripe/connect`, { fields: { secretKey: "sk_test_invalidinvalid" } }))).code).toBe("INTEGRATION_VERIFICATION_FAILED");
    // Razorpay starts in error; new credentials fix it.
    expect((await call<IntegrationProvider>("POST", `${ORG}/integrations/razorpay/test`)).connection?.status).toBe("ERROR");
    const fixed = await call<IntegrationProvider>("POST", `${ORG}/integrations/razorpay/connect`, { fields: { keyId: "rzp_test_AbCdEf1234", keySecret: "s3cr3tvalue123" } });
    expect(fixed.connection?.status).toBe("CONNECTED");
    expect(fixed.connection?.accountLabel).toBe("Test mode");
    expect(lastActivity().action).toBe("integration.connected");
    // OAuth: straight back to the integrations page.
    const { authorizeUrl } = await call<{ authorizeUrl: string }>("POST", `${ORG}/integrations/zoom/oauth/start`, {});
    expect(authorizeUrl).toContain("/dashboard/integrations?provider=zoom&result=connected");
    expect((await call<IntegrationProvider>("GET", `${ORG}/integrations/zoom`)).connection?.status).toBe("CONNECTED");
    const re = await call<ReconnectResult>("POST", `${ORG}/integrations/hubspot/reconnect`);
    expect(re.authorizeUrl).toBeTruthy();
    expect(re.provider.connection?.status).toBe("CONNECTED");
    const off = await call<IntegrationProvider>("DELETE", `${ORG}/integrations/slack`);
    expect(off.connection?.status).toBe("DISCONNECTED");
    expect((await failure(call("DELETE", `${ORG}/integrations/slack`))).code).toBe("INTEGRATION_NOT_CONNECTED");
    expect((await failure(call("POST", `${ORG}/integrations/slack/test`))).code).toBe("INTEGRATION_NOT_CONNECTED");
  });

  it("lets employees view but not manage", async () => {
    signInAs("employee");
    expect((await call<IntegrationProvider[]>("GET", `${ORG}/integrations`)).length).toBe(16);
    expect((await failure(call("DELETE", `${ORG}/integrations/google`))).status).toBe(403);
  });

  it("works for a brand-new organization", async () => {
    const org = await call<{ id: string }>("POST", "/organizations", { name: "Fresh Co" });
    const base = `/organizations/${org.id}`;
    expect((await call<IntegrationProvider[]>("GET", `${base}/integrations`)).every((p) => p.connection === null)).toBe(true);
    expect((await call<Paginated<ApiKey>>("GET", `${base}/api-keys`)).total).toBe(0);
    expect((await call<Paginated<Webhook>>("GET", `${base}/webhooks`)).total).toBe(0);
    expect((await call<SecuritySettings>("GET", `${base}/security/settings`)).passwordMinLength).toBe(12);
    expect((await call<SecurityScore>("GET", `${base}/security/score`)).score).toBeGreaterThan(0);
    expect((await call<DeveloperOverview>("GET", `${base}/developer/overview`)).counts.apiKeys).toBe(0);
  });
});
