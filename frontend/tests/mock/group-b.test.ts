import { beforeEach, describe, expect, it } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { Workspace, WorkspaceDetail, WorkspaceMember, WorkspaceSettings } from "@/features/organization/workspaces/models/types";
import type { Branding, BusinessHours, Holiday, Localization, Location, OrganizationProfile } from "@/features/organization/models/types";
import type { AiSettings, AiSettingsOptions } from "@/features/settings/models/types";
import type { StorageUsage, StoredFile } from "@/features/foundation/storage/models/types";
import type {
  BillingAccount,
  BillingOverview,
  ChangePlanResult,
  Coupon,
  Invoice,
  InvoiceDetail,
  Payment,
  PaymentMethod,
  PlanCatalog,
  PlanQuote,
  Subscription,
  UsageSummary,
} from "@/features/foundation/billing/models/types";
import type { MeResponse, Organization } from "@/services/api/types";
import { getDb } from "@/services/mock/db";
import { call, failure, ORG, signInAs } from "./helpers";

const PNG_1PX = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const form = (f: File, fields: Record<string, string> = {}) => {
  const fd = new FormData();
  fd.append("file", f);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
};

describe("mock workspaces", () => {
  beforeEach(() => signInAs("superadmin"));

  it("lists, filters and searches workspaces", async () => {
    const all = await call<{ workspaces: Workspace[] }>("GET", `${ORG}/workspaces`);
    expect(all.workspaces.length).toBe(5);
    expect(all.workspaces[0]!.memberCount).toBeGreaterThan(0);
    const archived = await call<{ workspaces: Workspace[] }>("GET", `${ORG}/workspaces?status=ARCHIVED`);
    expect(archived.workspaces.map((w) => w.slug)).toEqual(["voice-ai-pilot"]);
    const search = await call<{ workspaces: Workspace[] }>("GET", `${ORG}/workspaces?search=pipeline`);
    expect(search.workspaces.map((w) => w.name)).toEqual(["Sales"]);
  });

  it("serves detail, settings and members", async () => {
    const d = await call<WorkspaceDetail>("GET", `${ORG}/workspaces/ws_support`);
    expect(d.settings.workspaceId).toBe("ws_support");
    expect(d.settings.preferences.autoTranslate).toBe(true);
    expect((await call<WorkspaceSettings>("GET", `${ORG}/workspaces/ws_support/settings`)).color).toBe("#0EA5E9");
    const m = await call<{ members: WorkspaceMember[] }>("GET", `${ORG}/workspaces/ws_support/members`);
    expect(m.members.some((x) => x.user.email === "employee@waivenexa.ai")).toBe(true);
  });

  it("creates, edits, archives, restores and deletes", async () => {
    const w = await call<Workspace>("POST", `${ORG}/workspaces`, { name: "Finance Ops", color: "#123abc", icon: "💰", memberIds: ["usr_rahul"] });
    expect(w).toMatchObject({ slug: "finance-ops", color: "#123ABC", memberCount: 2, status: "ACTIVE" });
    expect((await failure(call("POST", `${ORG}/workspaces`, { name: "Dup", slug: "sales" }))).code).toBe("SLUG_TAKEN");
    expect((await failure(call("POST", `${ORG}/workspaces`, { name: "Bad", memberIds: ["usr_olivia"] }))).code).toBe("MEMBER_NOT_FOUND");
    expect((await call<Workspace>("PATCH", `${ORG}/workspaces/${w.id}`, { name: "Finance & Ops", description: "Money" })).name).toBe("Finance & Ops");
    expect((await call<Workspace>("POST", `${ORG}/workspaces/${w.id}/archive`)).status).toBe("ARCHIVED");
    expect((await call<Workspace>("POST", `${ORG}/workspaces/${w.id}/restore`)).archivedAt).toBeNull();
    const s = await call<WorkspaceSettings>("PATCH", `${ORG}/workspaces/${w.id}/settings`, { timezone: "Asia/Kolkata", allowMemberInvites: false, preferences: { region: "south", x: null } });
    expect(s).toMatchObject({ timezone: "Asia/Kolkata", allowMemberInvites: false, preferences: { region: "south" } });
    await call("DELETE", `${ORG}/workspaces/${w.id}`);
    expect((await failure(call("GET", `${ORG}/workspaces/${w.id}`))).code).toBe("WORKSPACE_NOT_FOUND");
    expect(getDb().audit.some((a) => a.module === "Workspaces" && a.action === "DELETE")).toBe(true);
  });

  it("manages members", async () => {
    const added = await call<{ added: number }>("POST", `${ORG}/workspaces/ws_marketing/members`, { userIds: ["usr_olivia", "usr_kavya"], role: "VIEWER" }).catch((e) => e);
    expect(added.code).toBe("MEMBER_NOT_FOUND");
    const ok = await call<{ added: number; members: WorkspaceMember[] }>("POST", `${ORG}/workspaces/ws_marketing/members`, { userIds: ["usr_kavya", "usr_sofia"], role: "VIEWER" });
    expect(ok.added).toBe(1);
    const m = await call<WorkspaceMember>("PATCH", `${ORG}/workspaces/ws_marketing/members/usr_kavya`, { role: "ADMIN" });
    expect(m.role).toBe("ADMIN");
    await call("DELETE", `${ORG}/workspaces/ws_marketing/members/usr_kavya`);
    expect((await failure(call("PATCH", `${ORG}/workspaces/ws_marketing/members/usr_kavya`, { role: "MEMBER" }))).code).toBe("WORKSPACE_MEMBER_NOT_FOUND");
  });

  it("denies employees creating workspaces", async () => {
    signInAs("employee");
    expect((await failure(call("POST", `${ORG}/workspaces`, { name: "Nope" }))).status).toBe(403);
  });

  it("works for a brand-new organization from the onboarding wizard", async () => {
    const org = await call<Organization>("POST", "/organizations", { name: "Acme Robotics" });
    const base = `/organizations/${org.id}`;
    expect((await call<{ workspaces: Workspace[] }>("GET", `${base}/workspaces`)).workspaces).toEqual([]);
    const w = await call<Workspace>("POST", `${base}/workspaces`, { name: "General" });
    expect(w).toMatchObject({ organizationId: org.id, slug: "general", memberCount: 1 });
    const loc = await call<Localization>("PATCH", `${base}/localization`, { country: "IN", timezone: "Asia/Kolkata", currency: "INR", defaultLanguage: "en", languages: ["en", "hi"] });
    expect(loc).toMatchObject({ country: "IN", countryName: "India", currency: "INR" });
    const overview = await call<BillingOverview>("GET", `${base}/billing`);
    expect(overview.subscription.planId).toBe("free");
    expect(overview.currency).toBe("INR");
    const usage = await call<StorageUsage>("GET", `${base}/storage/usage`);
    expect(usage).toMatchObject({ usedBytes: 0, fileCount: 0, quotaBytes: 1024 ** 3, planKey: "free" });
    expect((await call<{ holidays: Holiday[] }>("GET", `${base}/holidays?year=2026`)).holidays).toEqual([]);
    expect((await call<BusinessHours>("GET", `${base}/business-hours`)).days[1]).toMatchObject({ isWorkingDay: true, opensAt: "09:00" });
    expect((await call<AiSettings>("GET", `${base}/settings/ai`)).aiDefaultModel).toBe("claude-sonnet-5-5");
  });
});

describe("mock organization", () => {
  beforeEach(() => signInAs("admin"));

  it("reads and updates the profile", async () => {
    const p = await call<OrganizationProfile>("GET", ORG);
    expect(p).toMatchObject({ name: "WaiveNexa Technologies", country: "IN", timezone: "Asia/Kolkata", currency: "INR", role: "ADMIN" });
    const after = await call<OrganizationProfile>("PATCH", ORG, { name: "WaiveNexa Technologies", slug: "waivenexa", website: "https://www.waivenexa.ai", legalName: null });
    expect(after.website).toBe("https://www.waivenexa.ai");
    expect(after.legalName).toBeNull();
    const me = await call<MeResponse>("GET", "/auth/me");
    expect(me.memberships[0]?.organization.slug).toBe("waivenexa");
  });

  it("validates localization", async () => {
    expect((await call<Localization>("GET", `${ORG}/localization`)).languages).toContain("hi");
    expect((await failure(call("PATCH", `${ORG}/localization`, { languages: ["en"], defaultLanguage: "hi" }))).code).toBe("DEFAULT_LANGUAGE_NOT_ENABLED");
  });

  it("updates branding and uploads / removes the logo", async () => {
    expect((await call<Branding>("GET", `${ORG}/branding`)).fontFamily).toBe("Inter");
    expect((await call<Branding>("PATCH", `${ORG}/branding`, { primaryColor: "#111111" })).primaryColor).toBe("#111111");
    const up = await call<Branding>("POST", `${ORG}/branding/logo?variant=logoDark`, form(new File([PNG_1PX], "logo.png", { type: "image/png" })));
    expect(up.logoDarkUrl).toMatch(/^data:image\/png;base64,/);
    const bad = await failure(call("POST", `${ORG}/branding/logo?variant=logo`, form(new File(["hello"], "x.txt", { type: "text/plain" }))));
    expect(bad.code).toBe("UNSUPPORTED_FILE_TYPE");
    expect((await call<Branding>("DELETE", `${ORG}/branding/logo?variant=logoDark`)).logoDarkUrl).toBeNull();
  });

  it("replaces business hours", async () => {
    const h = await call<BusinessHours>("GET", `${ORG}/business-hours`);
    expect(h.days[1]).toMatchObject({ dayName: "Monday", opensAt: "09:30", closesAt: "18:30" });
    const days = h.days.map((d) => (d.dayOfWeek === 6 ? { ...d, isWorkingDay: true, opensAt: "10:00", closesAt: "14:00" } : d));
    expect((await call<BusinessHours>("PUT", `${ORG}/business-hours`, { days })).days[6]!.isWorkingDay).toBe(true);
    const bad = days.map((d) => (d.dayOfWeek === 2 ? { ...d, opensAt: "19:00" } : d));
    expect((await failure(call("PUT", `${ORG}/business-hours`, { days: bad }))).code).toBe("BUSINESS_HOURS_INVALID");
  });

  it("lists and edits holidays", async () => {
    const year = new Date().getUTCFullYear();
    const list = await call<{ holidays: Holiday[] }>("GET", `${ORG}/holidays?year=${year}`);
    expect(list.holidays.find((h) => h.name === "Republic Day")?.occursOn).toBe(`${year}-01-26`);
    expect(list.holidays.some((h) => h.name === "Diwali (Deepavali)")).toBe(true);
    const h = await call<Holiday>("POST", `${ORG}/holidays`, { name: "Company Day", date: `${year}-06-12`, recurring: true });
    expect((await failure(call("POST", `${ORG}/holidays`, { name: "Company Day", date: `${year}-06-12` }))).code).toBe("HOLIDAY_EXISTS");
    expect((await call<Holiday>("PATCH", `${ORG}/holidays/${h.id}`, { description: "Founders' day" })).description).toBe("Founders' day");
    await call("DELETE", `${ORG}/holidays/${h.id}`);
    expect((await failure(call("POST", `${ORG}/holidays`, { name: "X", date: `${year}-02-30` }))).code).toBe("INVALID_DATE");
  });

  it("manages locations", async () => {
    const page = await call<Paginated<Location>>("GET", `${ORG}/locations?page=1&pageSize=10&sort=name&order=asc`);
    expect(page.total).toBe(4);
    expect(page.items[0]!.name).toBe("Bengaluru HQ");
    expect((await call<Paginated<Location>>("GET", `${ORG}/locations?search=singapore`)).items).toHaveLength(1);
    const l = await call<Location>("POST", `${ORG}/locations`, { name: "Hyderabad", addressLine1: "HITEC City", city: "Hyderabad", country: "IN", isPrimary: true, phone: "+914012345678" });
    expect(l.isPrimary).toBe(true);
    expect((await failure(call("POST", `${ORG}/locations`, { name: "hyderabad", addressLine1: "x", city: "y", country: "IN" }))).code).toBe("LOCATION_EXISTS");
    expect((await call<Location>("PATCH", `${ORG}/locations/${l.id}`, { city: "Hyderabad, Telangana" })).city).toBe("Hyderabad, Telangana");
    await call("DELETE", `${ORG}/locations/${l.id}`);
    expect((await call<Paginated<Location>>("GET", `${ORG}/locations`)).items.filter((x) => x.isPrimary)).toHaveLength(1);
  });

  it("only lets the owner delete the organization, with the slug as confirmation", async () => {
    expect((await failure(call("DELETE", `${ORG}?confirm=waivenexa`))).status).toBe(403);
    signInAs("superadmin");
    expect((await failure(call("DELETE", `${ORG}?confirm=nope`))).code).toBe("CONFIRMATION_MISMATCH");
    await call("DELETE", `${ORG}?confirm=waivenexa`);
    expect((await call<MeResponse>("GET", "/auth/me")).memberships).toHaveLength(0);
  });

  it("denies employees editing the organization", async () => {
    signInAs("employee");
    expect((await call<Branding>("GET", `${ORG}/branding`)).primaryColor).toBeTruthy();
    expect((await failure(call("PATCH", `${ORG}/branding`, { primaryColor: "#000000" }))).status).toBe(403);
  });
});

describe("mock settings", () => {
  beforeEach(() => signInAs("admin"));

  it("reads options, updates and resets AI defaults", async () => {
    const opts = await call<AiSettingsOptions>("GET", `${ORG}/settings/ai/options`);
    expect(opts.models.length).toBe(4);
    const s = await call<AiSettings>("GET", `${ORG}/settings/ai`);
    expect(s.promptGuardrails.length).toBeGreaterThan(0);
    const u = await call<AiSettings>("PATCH", `${ORG}/settings/ai`, { aiTemperature: 0.7, aiTone: "concise", promptGuardrails: ["Be nice"] });
    expect(u).toMatchObject({ aiTemperature: 0.7, aiTone: "concise", promptGuardrails: ["Be nice"] });
    expect((await failure(call("PATCH", `${ORG}/settings/ai`, { aiTemperature: 3 }))).code).toBe("VALIDATION_FAILED");
    const r = await call<AiSettings>("POST", `${ORG}/settings/ai/reset`);
    expect(r).toMatchObject(opts.defaults);
  });

  it("denies employees changing AI defaults", async () => {
    signInAs("employee");
    expect((await failure(call("PATCH", `${ORG}/settings/ai`, { aiTone: "friendly" }))).status).toBe(403);
  });
});

describe("mock storage", () => {
  beforeEach(() => signInAs("admin"));

  it("lists files with filters, search and sorting", async () => {
    const page = await call<Paginated<StoredFile>>("GET", `${ORG}/storage/files?page=1&pageSize=10&sort=createdAt&order=desc`);
    expect(page.total).toBe(35);
    expect(page.items).toHaveLength(10);
    expect(page.items[0]!.uploadedBy?.name).toBeTruthy();
    const images = await call<Paginated<StoredFile>>("GET", `${ORG}/storage/files?category=IMAGE`);
    expect(images.items.every((f) => f.category === "IMAGE" && f.previewable)).toBe(true);
    const bySize = await call<Paginated<StoredFile>>("GET", `${ORG}/storage/files?sort=size&order=desc&pageSize=1`);
    expect(bySize.items[0]!.name).toBe("call-recordings-archive-2026-Q3.zip");
    expect((await call<Paginated<StoredFile>>("GET", `${ORG}/storage/files?search=runbook`)).total).toBe(1);
  });

  it("reports usage against the plan quota", async () => {
    const u = await call<StorageUsage>("GET", `${ORG}/storage/usage`);
    expect(u.planKey).toBe("growth");
    expect(u.quotaBytes).toBe(100 * 1024 ** 3);
    expect(u.categories).toHaveLength(7);
    expect(u.categories.reduce((t, c) => t + c.count, 0)).toBe(u.fileCount);
  });

  it("uploads, downloads and deletes", async () => {
    const f = await call<StoredFile>("POST", `${ORG}/storage/files`, form(new File(["a,b\n1,2"], "report.csv", { type: "text/csv" })));
    expect(f).toMatchObject({ name: "report.csv", category: "EXPORT", size: 7 });
    expect(f.checksum).toHaveLength(64);
    const dl = await call<{ __file: true; content: string }>("GET", `${ORG}/storage/files/${f.id}/download`).catch((e) => e);
    expect(dl.status).toBe(500); // mockRequest refuses files; downloads go through mockDownload
    expect((await failure(call("POST", `${ORG}/storage/files`, form(new File(["x"], "run.exe"))))).code).toBe("FILE_TYPE_NOT_ALLOWED");
    await call("DELETE", `${ORG}/storage/files/${f.id}`);
    expect((await failure(call("GET", `${ORG}/storage/files/${f.id}`))).code).toBe("FILE_NOT_FOUND");
  });

  it("denies employees deleting files", async () => {
    signInAs("employee");
    expect((await failure(call("DELETE", `${ORG}/storage/files/file_001`))).status).toBe(403);
  });
});

describe("mock billing", () => {
  beforeEach(() => signInAs("superadmin"));

  it("serves the overview, plans, usage and account", async () => {
    const o = await call<BillingOverview>("GET", `${ORG}/billing`);
    expect(o.subscription).toMatchObject({ planId: "growth", planName: "Business", status: "ACTIVE", billingCycle: "MONTHLY", currency: "INR", price: 699900 });
    expect(o.provider).toEqual({ name: "manual", configured: true, hostedCheckout: false });
    const plans = await call<PlanCatalog>("GET", `${ORG}/billing/plans`);
    expect(plans.plans.map((p) => p.id)).toEqual(["free", "starter", "growth", "enterprise"]);
    expect(plans.plans.find((p) => p.current)?.id).toBe("growth");
    const usage = await call<UsageSummary>("GET", `${ORG}/billing/usage`);
    expect(usage.metrics.map((m) => m.key)).toEqual(["seats", "storage", "ai_credits", "voice_minutes", "whatsapp_messages", "api_calls"]);
    expect(usage.metrics.find((m) => m.key === "whatsapp_messages")!.percent).toBeGreaterThan(80);
    expect((await call<BillingAccount>("GET", `${ORG}/billing/account`)).taxId).toBe("29AACCW4567K1Z5");
  });

  it("lists invoices, payments and payment methods", async () => {
    const inv = await call<Paginated<Invoice>>("GET", `${ORG}/billing/invoices?page=1&pageSize=10`);
    expect(inv.total).toBe(13);
    expect(inv.items[0]!.status).toBe("OPEN");
    expect((await call<Paginated<Invoice>>("GET", `${ORG}/billing/invoices?status=OPEN`)).total).toBe(1);
    const d = await call<InvoiceDetail>("GET", `${ORG}/billing/invoices/inv_seed_01`);
    expect(d.lineItems.length).toBeGreaterThan(0);
    expect(d.payments[0]!.status).toBe("SUCCEEDED");
    const pays = await call<Paginated<Payment>>("GET", `${ORG}/billing/payments?page=1&pageSize=25`);
    expect(pays.items.some((p) => p.status === "FAILED")).toBe(true);
    expect(pays.items[0]!.invoiceNumber).toMatch(/^WN-\d{4}-\d{6}$/);
    const methods = await call<{ items: PaymentMethod[] }>("GET", `${ORG}/billing/payment-methods`);
    expect(methods.items[0]).toMatchObject({ isDefault: true, label: "Visa •••• 4242" });
    expect(methods.items.some((m) => m.expired)).toBe(true);
  });

  it("previews, changes plan with a coupon, records payment, cancels and resumes", async () => {
    const q = await call<PlanQuote>("GET", `${ORG}/billing/plans/preview?planId=enterprise&billingCycle=YEARLY&couponCode=welcome20`);
    expect(q).toMatchObject({ direction: "upgrade", credit: 0, blockers: [] });
    expect(q.discount).toBe(Math.round(q.subtotal * 0.2));
    const down = await call<PlanQuote>("GET", `${ORG}/billing/plans/preview?planId=starter&billingCycle=MONTHLY`);
    expect(down.blockers[0]?.code).toBe("SEAT_LIMIT_EXCEEDED");
    expect((await failure(call("GET", `${ORG}/billing/plans/preview?planId=growth&billingCycle=MONTHLY`))).code).toBe("PLAN_UNCHANGED");
    expect((await failure(call("GET", `${ORG}/billing/plans/preview?planId=growth&billingCycle=YEARLY&couponCode=DIWALI25`))).code).toBe("COUPON_EXPIRED");

    const res = await call<ChangePlanResult>("POST", `${ORG}/billing/subscription/change`, { planId: "enterprise", billingCycle: "YEARLY", couponCode: "WELCOME20" });
    expect(res.status).toBe("applied");
    expect(res.subscription).toMatchObject({ planId: "enterprise", billingCycle: "YEARLY", couponCode: "WELCOME20" });
    expect(res.invoice?.status).toBe("OPEN");
    expect((await call<InvoiceDetail>("GET", `${ORG}/billing/invoices/inv_seed_00`)).status).toBe("VOID");
    const paid = await call<InvoiceDetail>("POST", `${ORG}/billing/invoices/${res.invoice!.id}/pay`, { reference: "UTR12345" });
    expect(paid).toMatchObject({ status: "PAID" });
    expect(paid.payments[0]).toMatchObject({ providerRef: "UTR12345", methodLabel: "Visa •••• 4242" });
    expect((await failure(call("POST", `${ORG}/billing/invoices/${res.invoice!.id}/pay`, {}))).code).toBe("INVOICE_NOT_OPEN");

    const c = await call<Subscription>("POST", `${ORG}/billing/subscription/cancel`);
    expect(c.cancelAtPeriodEnd).toBe(true);
    expect(c.renewsAt).toBeNull();
    expect((await failure(call("POST", `${ORG}/billing/subscription/cancel`))).code).toBe("ALREADY_CANCELED");
    expect((await call<Subscription>("POST", `${ORG}/billing/subscription/resume`)).cancelAtPeriodEnd).toBe(false);
    expect((await call<{ items: Payment[] }>("GET", `${ORG}/billing/payments`)).items[0]!.providerRef).toBe("UTR12345");
    expect(getDb().activity.some((a) => a.action === "billing.subscription_updated")).toBe(true);
  });

  it("applies coupons and manages payment methods and billing details", async () => {
    const applied = await call<{ subscription: Subscription; coupon: Coupon }>("POST", `${ORG}/billing/coupons/apply`, { code: "WELCOME20" });
    expect(applied.subscription.couponCode).toBe("WELCOME20");
    expect((await failure(call("POST", `${ORG}/billing/coupons/apply`, { code: "WELCOME20" }))).code).toBe("COUPON_ALREADY_APPLIED");
    expect((await failure(call("POST", `${ORG}/billing/coupons/apply`, { code: "NOPE" }))).code).toBe("COUPON_NOT_FOUND");

    const pm = await call<PaymentMethod>("POST", `${ORG}/billing/payment-methods`, { type: "card", providerRef: "pm_test_1234", brand: "Visa", last4: "1111", expMonth: 12, expYear: new Date().getUTCFullYear() + 3, makeDefault: true });
    expect(pm).toMatchObject({ label: "Visa •••• 1111", isDefault: true });
    expect((await failure(call("POST", `${ORG}/billing/payment-methods`, { type: "card", providerRef: "pm_x_1", last4: "1111" }))).code).toBe("CARD_DETAILS_REQUIRED");
    const def = await call<PaymentMethod>("POST", `${ORG}/billing/payment-methods/pm_mc5454/default`);
    expect(def.label).toBe("Mastercard •••• 5454");
    await call("DELETE", `${ORG}/billing/payment-methods/pm_mc5454`);
    expect((await call<{ items: PaymentMethod[] }>("GET", `${ORG}/billing/payment-methods`)).items.filter((m) => m.isDefault)).toHaveLength(1);

    const acc = await call<BillingAccount>("PUT", `${ORG}/billing/account`, { billingEmail: "Accounts@WaiveNexa.ai", currency: "USD" });
    expect(acc).toMatchObject({ billingEmail: "accounts@waivenexa.ai", currency: "USD" });
    expect((await call<BillingOverview>("GET", `${ORG}/billing`)).subscription.price).toBe(9900);
  });

  it("lets admins read billing but not manage it", async () => {
    signInAs("admin");
    expect((await call<BillingOverview>("GET", `${ORG}/billing`)).subscription.planId).toBe("growth");
    expect((await failure(call("POST", `${ORG}/billing/subscription/change`, { planId: "enterprise", billingCycle: "MONTHLY" }))).status).toBe(403);
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/billing/invoices`))).status).toBe(403);
  });
});

describe("mock downloads", () => {
  beforeEach(() => signInAs("superadmin"));

  const download = async (path: string) => {
    const { Router } = await import("@/services/mock/router");
    const { mockModules } = await import("@/services/mock/modules");
    const r = new Router();
    mockModules.forEach((m) => m.routes(r));
    return (await r.handle(getDb(), "GET", path, undefined)) as { __file: true; name: string; type: string; content: string };
  };

  it("renders invoices as HTML and CSV", async () => {
    const html = await download(`${ORG}/billing/invoices/inv_seed_01/download?format=html`);
    expect(html.type).toBe("text/html");
    expect(html.content).toContain("WaiveNexa Technologies Private Limited");
    const csv = await download(`${ORG}/billing/invoices/inv_seed_01/download?format=csv`);
    expect(csv.name).toMatch(/^WN-\d{4}-\d{6}\.csv$/);
    expect(csv.content.split("\n")[0]).toBe("Description,Quantity,Unit price (INR),Amount (INR)");
  });

  it("downloads stored files and image previews", async () => {
    const doc = await download(`${ORG}/storage/files/file_001/download`);
    expect(doc.name).toBe("WaiveNexa Master Services Agreement v4.pdf.txt");
    const img = await download(`${ORG}/storage/files/file_009/download?inline=true`);
    expect(img.type).toBe("image/svg+xml");
  });
});
