/**
 * Mock Organization management (services/authentication-service/src/organization-management and
 * foundation/organization): profile, localization, branding (+ logo uploads), business hours,
 * holidays, organization settings, office locations and deleting the organization.
 *
 * Storage (read by other modules through the exported helpers):
 *   singleton "orgProfiles"       OrgProfileExtras  → orgLocalization(db, orgId) for timezone / currency / languages
 *   singleton "orgBranding"       BrandingRow
 *   singleton "orgBusinessHours"  { days: BusinessDay[] }
 *   singleton "orgSettings"       OrgSettingsRow
 *   table     "holidays"          HolidayRow
 *   table     "locations"         LocationRow (= API `Location` + organizationId)
 */
import type { Branding, BrandingAsset, BusinessDay, BusinessHours, Holiday, Localization, Location, OrganizationProfile, OrganizationSize } from "@/foundation/organization/types";
import data from "../data/organization.json";
import { badRequest, daysAgo, forbidden, matchesSearch, MockHttpError, notFound, nowIso, paginate, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { singleton, table, type MockDb } from "../core/tables";
import { effectivePermissions } from "../core/views";

const MODULE = "Organization";

/* ── storage shapes ─────────────────────────────────────────────────────── */

export interface OrgProfileExtras {
  legalName: string | null;
  website: string | null;
  description: string | null;
  country: string | null;
  timezone: string;
  currency: string;
  defaultLanguage: string;
  languages: string[];
}

export type BrandingRow = Omit<Branding, "organizationId">;

export interface OrgSettingsRow {
  organizationId: string;
  dateFormat: string;
  timeFormat: string;
  weekStartsOn: number;
  fiscalYearStartMonth: number;
  allowMemberInvites: boolean;
  allowedEmailDomains: string[];
  updatedAt: string | null;
}

export interface HolidayRow {
  id: string;
  organizationId: string;
  name: string;
  date: string;
  recurring: boolean;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LocationRow = Location & { organizationId: string };

/* ── defaults (a brand-new organization) ────────────────────────────────── */

export const DEFAULT_BRANDING: BrandingRow = {
  logoUrl: null,
  logoDarkUrl: null,
  faviconUrl: null,
  primaryColor: "#4F46E5",
  secondaryColor: "#0EA5E9",
  accentColor: "#F59E0B",
  fontFamily: null,
  emailFooter: null,
  updatedAt: null,
};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function defaultBusinessDays(open = "09:00", close = "17:00"): BusinessDay[] {
  return DAY_NAMES.map((dayName, dayOfWeek) => {
    const isWorkingDay = dayOfWeek >= 1 && dayOfWeek <= 5;
    return { dayOfWeek, dayName, isWorkingDay, opensAt: isWorkingDay ? open : null, closesAt: isWorkingDay ? close : null };
  });
}

export const orgProfile = (db: MockDb, organizationId: string) =>
  singleton<OrgProfileExtras>(db, "orgProfiles", organizationId, () => ({
    legalName: null,
    website: null,
    description: null,
    country: null,
    timezone: "UTC",
    currency: "USD",
    defaultLanguage: "en",
    languages: ["en"],
  }));

export const orgBranding = (db: MockDb, organizationId: string) => singleton<BrandingRow>(db, "orgBranding", organizationId, () => ({ ...DEFAULT_BRANDING }));
export const orgBusinessHours = (db: MockDb, organizationId: string) =>
  singleton<{ days: BusinessDay[] }>(db, "orgBusinessHours", organizationId, () => ({ days: defaultBusinessDays() }));
export const orgSettings = (db: MockDb, organizationId: string) =>
  singleton<OrgSettingsRow>(db, "orgSettings", organizationId, (id) => ({
    organizationId: id,
    dateFormat: "YYYY-MM-DD",
    timeFormat: "24h",
    weekStartsOn: 1,
    fiscalYearStartMonth: 1,
    allowMemberInvites: true,
    allowedEmailDomains: [],
    updatedAt: null,
  }));
export const holidaysTable = (db: MockDb) => table<HolidayRow>(db, "holidays");
export const locationsTable = (db: MockDb) => table<LocationRow>(db, "locations");

function countryName(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? null;
  } catch {
    return null;
  }
}

/** Country / time zone / currency / languages of an organization (new organizations: UTC, USD, en). */
export function orgLocalization(db: MockDb, organizationId: string): Localization {
  const p = orgProfile(db, organizationId);
  return {
    country: p.country,
    countryName: countryName(p.country),
    timezone: p.timezone,
    currency: p.currency,
    defaultLanguage: p.defaultLanguage,
    languages: [...p.languages],
  };
}

function profileView(ctx: OrgContext): OrganizationProfile & { permissions: string[] } {
  const o = ctx.org;
  const p = orgProfile(ctx.db, o.id);
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    size: (o.size as OrganizationSize | null) ?? null,
    industry: o.industry,
    legalName: p.legalName,
    website: p.website,
    description: p.description,
    country: p.country,
    timezone: p.timezone,
    currency: p.currency,
    defaultLanguage: p.defaultLanguage,
    languages: [...p.languages],
    role: ctx.membership.role,
    permissions: effectivePermissions(ctx.db, ctx.membership),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

const brandingView = (db: MockDb, organizationId: string): Branding => ({ organizationId, ...orgBranding(db, organizationId) });

function holidayView(h: HolidayRow, year?: number): Holiday {
  let occursOn = h.date;
  if (year && h.recurring) {
    let md = h.date.slice(5);
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    if (md === "02-29" && !leap) md = "02-28";
    occursOn = `${String(year).padStart(4, "0")}-${md}`;
  }
  return { id: h.id, name: h.name, date: h.date, recurring: h.recurring, description: h.description, occursOn, createdAt: h.createdAt, updatedAt: h.updatedAt };
}

const locationView = ({ organizationId: _o, ...l }: LocationRow): Location => ({ ...l });

/* ── validation helpers ─────────────────────────────────────────────────── */

const HEX = /^#[0-9a-fA-F]{6}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SIZES: OrganizationSize[] = ["SIZE_1_10", "SIZE_11_50", "SIZE_51_200", "SIZE_201_1000", "SIZE_1001_PLUS"];

function optText(v: unknown, field: string, max: number): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw badRequest(`${field} must be text`, "VALIDATION_FAILED", { field });
  const s = v.trim();
  if (s.length > max) throw badRequest(`${field} must be ${max} characters or fewer`, "VALIDATION_FAILED", { field });
  return s === "" ? null : s;
}

function reqText(v: unknown, field: string, min: number, max: number): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min || s.length > max) throw badRequest(`${field} must be ${min}-${max} characters`, "VALIDATION_FAILED", { field });
  return s;
}

function validDate(value: unknown): string {
  const s = String(value ?? "");
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw badRequest(`${s || "date"} is not a valid calendar date`, "INVALID_DATE");
  }
  return s;
}

function validTimeZone(tz: unknown): string {
  const s = String(tz ?? "");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: s });
    return s;
  } catch {
    throw badRequest(`${s} is not a valid IANA time zone`, "VALIDATION_FAILED", { field: "timezone" });
  }
}

/** Reads an uploaded image into a data URL (kept small: the mock database lives in localStorage). */
const MAX_ASSET_BYTES = 200 * 1024;
async function imageDataUrl(file: File): Promise<string> {
  const buf = new Uint8Array(typeof file.arrayBuffer === "function" ? await file.arrayBuffer() : await new Response(file).arrayBuffer());
  if (buf.length === 0) throw badRequest("The file is empty", "FILE_EMPTY");
  if (buf.length > MAX_ASSET_BYTES) throw badRequest("Images must be 200 KB or smaller in demo mode", "FILE_TOO_LARGE", { maxBytes: MAX_ASSET_BYTES });
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.slice(from, to));
  let type: string | null = null;
  if (buf[0] === 0x89 && ascii(1, 4) === "PNG") type = "image/png";
  else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) type = "image/jpeg";
  else if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") type = "image/webp";
  else if (/^GIF8[79]a$/.test(ascii(0, 6))) type = "image/gif";
  else if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) type = "image/x-icon";
  else {
    const head = new TextDecoder().decode(buf.slice(0, 1024)).trimStart().toLowerCase();
    if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
      const text = new TextDecoder().decode(buf).toLowerCase();
      if (/<script|javascript:|\son[a-z]+\s*=|<foreignobject/.test(text)) throw badRequest("SVG images may not contain scripts or event handlers", "UNSAFE_SVG");
      type = "image/svg+xml";
    }
  }
  if (!type) throw badRequest("Upload a PNG, JPEG, WebP, GIF, SVG or ICO image", "UNSUPPORTED_FILE_TYPE");
  let binary = "";
  for (let i = 0; i < buf.length; i += 0x8000) binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/** Inline images are summarised in the audit log instead of copying base64 into it. */
const brandingAudit = (b: BrandingRow) =>
  Object.fromEntries(
    Object.entries(b)
      .filter(([k]) => k !== "updatedAt")
      .map(([k, v]) => [k, typeof v === "string" && v.startsWith("data:") ? `${v.slice(5, v.indexOf(";"))} upload (${Math.round((v.length * 3) / 4 / 1024)} KB)` : v]),
  );

const changed = (ctx: OrgContext, section: string, entityType: string, oldValue: Record<string, unknown>, newValue: Record<string, unknown>) => {
  logActivity(ctx, { category: "ORGANIZATION", action: "organization.updated", description: `Updated the organization ${section}`, target: { type: "organization", id: ctx.organizationId }, metadata: { section } });
  logAudit(ctx, { module: MODULE, action: "UPDATE", entityType, entityId: ctx.organizationId, oldValue, newValue });
};

const ASSET_FIELDS: Record<BrandingAsset, "logoUrl" | "logoDarkUrl" | "faviconUrl"> = { logo: "logoUrl", logoDark: "logoDarkUrl", favicon: "faviconUrl" };

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  /* profile */
  r.org.get("", profileView, { permission: "org:read" });

  r.org.patch(
    "",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const o = ctx.org;
      const p = orgProfile(ctx.db, o.id);
      const before = profileView(ctx);
      if (b.name !== undefined) o.name = reqText(b.name, "name", 2, 100);
      if (b.slug !== undefined && b.slug !== o.slug) {
        const slug = String(b.slug).trim();
        if (!SLUG.test(slug)) throw badRequest("slug must be 3-48 lowercase letters, digits or hyphens", "VALIDATION_FAILED", { field: "slug" });
        if (ctx.db.organizations.some((x) => x.slug === slug && x.id !== o.id)) throw new MockHttpError(409, "SLUG_TAKEN", "Organization slug is already taken", { slug });
        o.slug = slug;
      }
      if (b.size !== undefined) {
        if (b.size !== null && !SIZES.includes(b.size as OrganizationSize)) throw badRequest("size is not valid");
        o.size = (b.size as OrganizationSize | null) ?? null;
      }
      if (b.industry !== undefined) o.industry = optText(b.industry, "industry", 100);
      if (b.legalName !== undefined) p.legalName = optText(b.legalName, "legalName", 200);
      if (b.website !== undefined) {
        const w = optText(b.website, "website", 2048);
        if (w && !/^https?:\/\/\S+$/i.test(w)) throw badRequest("website must be a full URL starting with https://", "VALIDATION_FAILED", { field: "website" });
        p.website = w;
      }
      if (b.description !== undefined) p.description = optText(b.description, "description", 1000);
      o.updatedAt = nowIso();
      const after = profileView(ctx);
      const pick = (v: OrganizationProfile) => ({ name: v.name, slug: v.slug, size: v.size, industry: v.industry, legalName: v.legalName, website: v.website, description: v.description });
      changed(ctx, "profile", "Organization", pick(before), pick(after));
      return after;
    },
    { permission: "org:update" },
  );

  r.org.delete(
    "",
    (ctx) => {
      if (ctx.membership.role !== "OWNER") throw forbidden("Only the organization owner can delete it.", "INSUFFICIENT_ROLE");
      ctx.require("org:delete");
      const o = ctx.org;
      if (qs.str(ctx.query, "confirm") !== o.slug) throw badRequest("Pass ?confirm=<organization slug> to delete this organization", "CONFIRMATION_MISMATCH");
      ctx.db.organizations.splice(ctx.db.organizations.indexOf(o), 1);
      for (let i = ctx.db.memberships.length - 1; i >= 0; i--) if (ctx.db.memberships[i]!.organizationId === o.id) ctx.db.memberships.splice(i, 1);
      logActivity(ctx, {
        category: "ORGANIZATION",
        action: "organization.deleted",
        description: `Deleted the organization ${o.name}`,
        target: { type: "organization", id: o.id },
        organizationId: null,
      });
      return { success: true };
    },
    { permission: "org:delete" },
  );

  /* localization (also the onboarding wizard's last step) */
  r.org.get("/localization", (ctx) => orgLocalization(ctx.db, ctx.organizationId), { permission: "org:read" });

  r.org.patch(
    "/localization",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const p = orgProfile(ctx.db, ctx.organizationId);
      const before = orgLocalization(ctx.db, ctx.organizationId);
      const languages = Array.isArray(b.languages) ? [...new Set((b.languages as unknown[]).map(String).filter(Boolean))] : p.languages;
      if (Array.isArray(b.languages) && (languages.length < 1 || languages.length > 20)) throw badRequest("Enable between 1 and 20 languages", "VALIDATION_FAILED", { field: "languages" });
      const defaultLanguage = b.defaultLanguage ? String(b.defaultLanguage) : p.defaultLanguage;
      if (!languages.includes(defaultLanguage)) {
        throw badRequest(`defaultLanguage "${defaultLanguage}" must be one of the enabled languages`, "DEFAULT_LANGUAGE_NOT_ENABLED", { defaultLanguage, languages });
      }
      if (b.country !== undefined) {
        const c = b.country === null || b.country === "" ? null : String(b.country).toUpperCase();
        if (c && !/^[A-Z]{2}$/.test(c)) throw badRequest("country must be an ISO 3166-1 alpha-2 code", "VALIDATION_FAILED", { field: "country" });
        p.country = c;
      }
      if (b.timezone) p.timezone = validTimeZone(b.timezone);
      if (b.currency) {
        const c = String(b.currency).toUpperCase();
        if (!/^[A-Z]{3}$/.test(c)) throw badRequest("currency must be an ISO 4217 code", "VALIDATION_FAILED", { field: "currency" });
        p.currency = c;
      }
      p.languages = languages;
      p.defaultLanguage = defaultLanguage;
      ctx.org.updatedAt = nowIso();
      const after = orgLocalization(ctx.db, ctx.organizationId);
      changed(ctx, "localization", "Organization", { ...before }, { ...after });
      return after;
    },
    { permission: "org:update" },
  );

  /* branding */
  r.org.get("/branding", (ctx) => brandingView(ctx.db, ctx.organizationId), { permission: "org:read" });

  r.org.patch(
    "/branding",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const row = orgBranding(ctx.db, ctx.organizationId);
      const before = brandingAudit(row);
      for (const k of ["primaryColor", "secondaryColor", "accentColor"] as const) {
        if (b[k] === undefined) continue;
        if (!HEX.test(String(b[k]))) throw badRequest(`${k} must be #RRGGBB`, "VALIDATION_FAILED", { field: k });
        row[k] = String(b[k]);
      }
      if (b.fontFamily !== undefined) row.fontFamily = optText(b.fontFamily, "fontFamily", 100);
      if (b.emailFooter !== undefined) row.emailFooter = optText(b.emailFooter, "emailFooter", 1000);
      row.updatedAt = nowIso();
      ctx.org.primaryColor = row.primaryColor;
      changed(ctx, "branding", "OrganizationBranding", before, brandingAudit(row));
      return brandingView(ctx.db, ctx.organizationId);
    },
    { permission: "org:update" },
  );

  const variantOf = (ctx: OrgContext): BrandingAsset => {
    const v = qs.str(ctx.query, "variant") ?? "logo";
    if (!(v in ASSET_FIELDS)) throw badRequest("variant must be logo, logoDark or favicon");
    return v as BrandingAsset;
  };

  r.org.post(
    "/branding/logo",
    async (ctx) => {
      const variant = variantOf(ctx);
      if (!ctx.file) throw badRequest('Attach an image in the "file" field', "FILE_REQUIRED");
      const url = await imageDataUrl(ctx.file);
      const row = orgBranding(ctx.db, ctx.organizationId);
      const before = brandingAudit(row);
      row[ASSET_FIELDS[variant]] = url;
      row.updatedAt = nowIso();
      if (variant === "logo") ctx.org.logoUrl = url;
      changed(ctx, "branding", "OrganizationBranding", before, brandingAudit(row));
      return brandingView(ctx.db, ctx.organizationId);
    },
    { permission: "org:update" },
  );

  r.org.delete(
    "/branding/logo",
    (ctx) => {
      const variant = variantOf(ctx);
      const row = orgBranding(ctx.db, ctx.organizationId);
      const before = brandingAudit(row);
      row[ASSET_FIELDS[variant]] = null;
      row.updatedAt = nowIso();
      if (variant === "logo") ctx.org.logoUrl = null;
      changed(ctx, "branding", "OrganizationBranding", before, brandingAudit(row));
      return brandingView(ctx.db, ctx.organizationId);
    },
    { permission: "org:update" },
  );

  /* business hours & working days */
  const hoursView = (ctx: OrgContext): BusinessHours => ({
    timezone: orgProfile(ctx.db, ctx.organizationId).timezone,
    days: orgBusinessHours(ctx.db, ctx.organizationId).days.map((d) => ({ ...d })),
  });

  r.org.get("/business-hours", hoursView, { permission: "org:read" });

  r.org.put(
    "/business-hours",
    (ctx) => {
      const input = ctx.body.days as Partial<BusinessDay>[] | undefined;
      if (!Array.isArray(input) || input.length !== 7 || new Set(input.map((d) => d.dayOfWeek)).size !== 7 || input.some((d) => !(Number(d.dayOfWeek) >= 0 && Number(d.dayOfWeek) <= 6))) {
        throw badRequest("days must contain exactly one entry for each dayOfWeek 0-6", "BUSINESS_HOURS_INCOMPLETE");
      }
      const bad = input.filter((d) => d.isWorkingDay && !(TIME.test(String(d.opensAt)) && TIME.test(String(d.closesAt)) && d.opensAt! < d.closesAt!));
      if (bad.length) throw badRequest("closesAt must be later than opensAt on working days", "BUSINESS_HOURS_INVALID", { days: bad.map((d) => d.dayOfWeek) });
      const store = orgBusinessHours(ctx.db, ctx.organizationId);
      const before = { days: store.days };
      store.days = [...input]
        .sort((a, b) => a.dayOfWeek! - b.dayOfWeek!)
        .map((d) => ({
          dayOfWeek: d.dayOfWeek!,
          dayName: DAY_NAMES[d.dayOfWeek!]!,
          isWorkingDay: !!d.isWorkingDay,
          opensAt: d.isWorkingDay ? d.opensAt! : null,
          closesAt: d.isWorkingDay ? d.closesAt! : null,
        }));
      changed(ctx, "business hours", "OrganizationBusinessHours", before, { days: store.days });
      return hoursView(ctx);
    },
    { permission: "org:update" },
  );

  r.org.get("/working-days", (ctx) => ({ workingDays: orgBusinessHours(ctx.db, ctx.organizationId).days.filter((d) => d.isWorkingDay).map((d) => d.dayOfWeek) }), {
    permission: "org:read",
  });

  r.org.put(
    "/working-days",
    (ctx) => {
      const set = new Set(((ctx.body.workingDays as number[]) ?? []).map(Number).filter((n) => n >= 0 && n <= 6));
      const store = orgBusinessHours(ctx.db, ctx.organizationId);
      const before = { workingDays: store.days.filter((d) => d.isWorkingDay).map((d) => d.dayOfWeek) };
      store.days = store.days.map((d) => {
        const isWorkingDay = set.has(d.dayOfWeek);
        return { ...d, isWorkingDay, opensAt: isWorkingDay ? (d.opensAt ?? "09:00") : null, closesAt: isWorkingDay ? (d.closesAt ?? "17:00") : null };
      });
      const after = { workingDays: [...set].sort((a, b) => a - b) };
      changed(ctx, "working days", "OrganizationBusinessHours", before, after);
      return after;
    },
    { permission: "org:update" },
  );

  /* holidays */
  const requireHoliday = (ctx: OrgContext) => {
    const h = holidaysTable(ctx.db).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
    if (!h) throw notFound("Holiday", "HOLIDAY_NOT_FOUND");
    return h;
  };
  const assertUnique = (ctx: OrgContext, name: string, date: string, exceptId?: string) => {
    if (holidaysTable(ctx.db).some((h) => h.organizationId === ctx.organizationId && h.id !== exceptId && h.name.toLowerCase() === name.toLowerCase() && h.date === date)) {
      throw new MockHttpError(409, "HOLIDAY_EXISTS", "A holiday with this name already exists on that date");
    }
  };

  r.org.get(
    "/holidays",
    (ctx) => {
      const yearRaw = qs.str(ctx.query, "year");
      const year = yearRaw ? Number(yearRaw) : undefined;
      if (year !== undefined && !(Number.isInteger(year) && year >= 1900 && year <= 2200)) throw badRequest("year must be between 1900 and 2200");
      const rows = holidaysTable(ctx.db).filter(
        (h) => h.organizationId === ctx.organizationId && (!year || (h.recurring ? Number(h.date.slice(0, 4)) <= year : Number(h.date.slice(0, 4)) === year)),
      );
      const holidays = rows.map((h) => holidayView(h, year)).sort((a, b) => a.occursOn.localeCompare(b.occursOn) || a.name.localeCompare(b.name));
      return { holidays };
    },
    { permission: "org:read" },
  );

  r.org.post(
    "/holidays",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const name = reqText(b.name, "name", 1, 100);
      const date = validDate(b.date);
      assertUnique(ctx, name, date);
      const now = nowIso();
      const h: HolidayRow = { id: uid("hol"), organizationId: ctx.organizationId, name, date, recurring: !!b.recurring, description: optText(b.description, "description", 500), createdAt: now, updatedAt: now };
      holidaysTable(ctx.db).push(h);
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.updated", description: `Added holiday ${name} (${date})`, target: { type: "holiday", id: h.id }, metadata: { section: "holidays" } });
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Holiday", entityId: h.id, newValue: { ...holidayView(h) } });
      return holidayView(h);
    },
    { permission: "org:update" },
  );

  r.org.patch(
    "/holidays/:id",
    (ctx) => {
      const h = requireHoliday(ctx);
      const before = { ...holidayView(h) };
      const b = ctx.body as Record<string, unknown>;
      const name = b.name !== undefined ? reqText(b.name, "name", 1, 100) : h.name;
      const date = b.date !== undefined ? validDate(b.date) : h.date;
      assertUnique(ctx, name, date, h.id);
      h.name = name;
      h.date = date;
      if (b.recurring !== undefined) h.recurring = !!b.recurring;
      if (b.description !== undefined) h.description = optText(b.description, "description", 500);
      h.updatedAt = nowIso();
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.updated", description: `Updated holiday ${h.name}`, target: { type: "holiday", id: h.id }, metadata: { section: "holidays" } });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Holiday", entityId: h.id, oldValue: before, newValue: { ...holidayView(h) } });
      return holidayView(h);
    },
    { permission: "org:update" },
  );

  r.org.delete(
    "/holidays/:id",
    (ctx) => {
      const h = requireHoliday(ctx);
      const rows = holidaysTable(ctx.db);
      rows.splice(rows.indexOf(h), 1);
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.updated", description: `Removed holiday ${h.name}`, target: { type: "holiday", id: h.id }, metadata: { section: "holidays" } });
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Holiday", entityId: h.id, oldValue: { ...holidayView(h) } });
      return { success: true };
    },
    { permission: "org:update" },
  );

  /* organization settings (date / time formats, invitations) */
  const settingsView = (ctx: OrgContext) => ({ ...orgSettings(ctx.db, ctx.organizationId), organizationId: ctx.organizationId });
  r.org.get("/settings", settingsView, { permission: "org:read" });
  r.org.patch(
    "/settings",
    (ctx) => {
      const s = orgSettings(ctx.db, ctx.organizationId);
      const { updatedAt: _u, ...before } = { ...s };
      const b = ctx.body as Record<string, unknown>;
      if (b.dateFormat !== undefined) s.dateFormat = String(b.dateFormat);
      if (b.timeFormat !== undefined) {
        if (!["12h", "24h"].includes(String(b.timeFormat))) throw badRequest("timeFormat must be 12h or 24h");
        s.timeFormat = String(b.timeFormat);
      }
      if (b.weekStartsOn !== undefined) s.weekStartsOn = Math.min(6, Math.max(0, Number(b.weekStartsOn) || 0));
      if (b.fiscalYearStartMonth !== undefined) s.fiscalYearStartMonth = Math.min(12, Math.max(1, Number(b.fiscalYearStartMonth) || 1));
      if (b.allowMemberInvites !== undefined) s.allowMemberInvites = !!b.allowMemberInvites;
      if (Array.isArray(b.allowedEmailDomains)) s.allowedEmailDomains = (b.allowedEmailDomains as unknown[]).map((d) => String(d).trim().toLowerCase()).filter(Boolean);
      s.updatedAt = nowIso();
      const { updatedAt: _a, ...after } = { ...s };
      changed(ctx, "settings", "OrganizationSettings", before, after);
      return settingsView(ctx);
    },
    { permission: "org:update" },
  );

  /* locations */
  const requireLocation = (ctx: OrgContext) => {
    const l = locationsTable(ctx.db).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
    if (!l) throw notFound("Location", "LOCATION_NOT_FOUND");
    return l;
  };
  const orgLocations = (ctx: OrgContext) => locationsTable(ctx.db).filter((l) => l.organizationId === ctx.organizationId);
  const assertNameFree = (ctx: OrgContext, name: string, exceptId?: string) => {
    if (orgLocations(ctx).some((l) => l.id !== exceptId && l.name.toLowerCase() === name.toLowerCase())) {
      throw new MockHttpError(409, "LOCATION_EXISTS", `A location named "${name}" already exists`, { field: "name" });
    }
  };
  const phone = (v: unknown) => {
    const s = optText(v, "phone", 20);
    if (s && !/^\+[1-9]\d{6,14}$/.test(s)) throw badRequest("phone must be in international format, e.g. +919876543210", "VALIDATION_FAILED", { field: "phone" });
    return s;
  };
  const country = (v: unknown) => {
    const c = String(v ?? "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) throw badRequest("Choose a country", "VALIDATION_FAILED", { field: "country" });
    return c;
  };

  r.org.get(
    "/locations",
    (ctx) => {
      const search = qs.str(ctx.query, "search");
      const sorters: Record<string, (l: LocationRow) => string> = {
        name: (l) => l.name.toLowerCase(),
        city: (l) => l.city.toLowerCase(),
        country: (l) => l.country,
        createdAt: (l) => l.createdAt,
        updatedAt: (l) => l.updatedAt,
      };
      const sortKey = qs.str(ctx.query, "sort");
      const by = sorters[sortKey ?? "name"] ?? sorters.name!;
      const dir = sortKey && qs.str(ctx.query, "order") === "desc" ? -1 : 1;
      // The primary location always comes first (the API orders by isPrimary desc, then the sort field).
      const rows = orgLocations(ctx)
        .filter((l) => matchesSearch(search, l.name, l.city, l.addressLine1, l.region))
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || by(a).localeCompare(by(b)) * dir);
      const page = paginate(rows, { ...ctx.query, sort: undefined });
      return { ...page, items: page.items.map(locationView) };
    },
    { permission: "org:read" },
  );

  r.org.get("/locations/:id", (ctx) => locationView(requireLocation(ctx)), { permission: "org:read" });

  r.org.post(
    "/locations",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const name = reqText(b.name, "name", 2, 100);
      assertNameFree(ctx, name);
      const isPrimary = b.isPrimary === undefined || b.isPrimary === null ? orgLocations(ctx).length === 0 : !!b.isPrimary;
      if (isPrimary) orgLocations(ctx).forEach((l) => (l.isPrimary = false));
      const now = nowIso();
      const l: LocationRow = {
        id: uid("loc"),
        organizationId: ctx.organizationId,
        name,
        addressLine1: reqText(b.addressLine1, "addressLine1", 1, 200),
        addressLine2: optText(b.addressLine2, "addressLine2", 200),
        city: reqText(b.city, "city", 1, 100),
        region: optText(b.region, "region", 100),
        postalCode: optText(b.postalCode, "postalCode", 20),
        country: country(b.country),
        timezone: b.timezone ? validTimeZone(b.timezone) : null,
        phone: phone(b.phone),
        isPrimary,
        createdAt: now,
        updatedAt: now,
      };
      locationsTable(ctx.db).push(l);
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.location_created", description: `Added location ${l.name}`, target: { type: "location", id: l.id } });
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "OrganizationLocation", entityId: l.id, newValue: { ...locationView(l) } });
      return locationView(l);
    },
    { permission: "org:update" },
  );

  r.org.patch(
    "/locations/:id",
    (ctx) => {
      const l = requireLocation(ctx);
      const before = { ...locationView(l) };
      const b = ctx.body as Record<string, unknown>;
      if (b.name !== undefined) {
        const name = reqText(b.name, "name", 2, 100);
        assertNameFree(ctx, name, l.id);
        l.name = name;
      }
      if (b.addressLine1 !== undefined) l.addressLine1 = reqText(b.addressLine1, "addressLine1", 1, 200);
      if (b.addressLine2 !== undefined) l.addressLine2 = optText(b.addressLine2, "addressLine2", 200);
      if (b.city !== undefined) l.city = reqText(b.city, "city", 1, 100);
      if (b.region !== undefined) l.region = optText(b.region, "region", 100);
      if (b.postalCode !== undefined) l.postalCode = optText(b.postalCode, "postalCode", 20);
      if (b.country !== undefined) l.country = country(b.country);
      if (b.timezone !== undefined) l.timezone = b.timezone ? validTimeZone(b.timezone) : null;
      if (b.phone !== undefined) l.phone = phone(b.phone);
      if (b.isPrimary === true && !l.isPrimary) {
        orgLocations(ctx).forEach((x) => (x.isPrimary = false));
        l.isPrimary = true;
      } else if (b.isPrimary === false) l.isPrimary = false;
      l.updatedAt = nowIso();
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.location_updated", description: `Updated location ${l.name}`, target: { type: "location", id: l.id } });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "OrganizationLocation", entityId: l.id, oldValue: before, newValue: { ...locationView(l) } });
      return locationView(l);
    },
    { permission: "org:update" },
  );

  r.org.delete(
    "/locations/:id",
    (ctx) => {
      const l = requireLocation(ctx);
      const rows = locationsTable(ctx.db);
      rows.splice(rows.indexOf(l), 1);
      if (l.isPrimary) {
        const next = orgLocations(ctx).sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
        if (next) next.isPrimary = true;
      }
      logActivity(ctx, { category: "ORGANIZATION", action: "organization.location_deleted", description: `Removed location ${l.name}`, target: { type: "location", id: l.id } });
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "OrganizationLocation", entityId: l.id, oldValue: { ...locationView(l) } });
      return { success: true };
    },
    { permission: "org:update" },
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

const mockModule: MockModule = {
  name: "organization",
  seed: (db) => {
    const org = DEMO_ORG_ID;
    Object.assign(orgProfile(db, org), data.profile);
    const { updatedDaysAgo, ...branding } = data.branding;
    Object.assign(orgBranding(db, org), { ...branding, updatedAt: daysAgo(updatedDaysAgo) });
    Object.assign(orgSettings(db, org), { ...data.settings, updatedAt: daysAgo(60) });

    const { opensAt, closesAt } = data.businessHours;
    orgBusinessHours(db, org).days = defaultBusinessDays(opensAt, closesAt);

    const year = new Date().getUTCFullYear();
    const holidays = holidaysTable(db);
    data.holidays.forEach((h, i) => {
      const hy = "yearOffset" in h ? year + (h.yearOffset ?? 0) : year - 1;
      holidays.push({
        id: `hol_${String(i + 1).padStart(2, "0")}`,
        organizationId: org,
        name: h.name,
        date: `${hy}-${h.md}`,
        recurring: !!(h as { recurring?: boolean }).recurring,
        description: h.description,
        createdAt: daysAgo(300 - i),
        updatedAt: daysAgo(120 - i),
      });
    });

    const locations = locationsTable(db);
    data.locations.forEach((l, i) => {
      const { createdDaysAgo, ...rest } = l;
      locations.push({ ...rest, organizationId: org, createdAt: daysAgo(createdDaysAgo), updatedAt: daysAgo(Math.max(1, createdDaysAgo - 30 - i * 7)) });
    });
  },
  routes,
};

export { mockModule as module };
