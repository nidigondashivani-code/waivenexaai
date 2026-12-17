/**
 * Mock `/auth/*` (sign-in, sign-up, email verification, password reset), public reference data and
 * organization creation (the onboarding wizard). The dummy verification / reset code is 123456.
 */
import type { MeResponse, Organization, PasswordStrengthResponse } from "@/services/api/types";
import { badRequest, conflict, daysAgo, MockHttpError, nowIso, slugify, uid, unauthorized } from "../http";
import type { MockModule, Router } from "../router";
import { currentProfile, findAccount, signIn, signOut, startSession } from "../auth-operations";
import { readSession } from "../session";
import { DEFAULT_ROLE_PERMISSIONS } from "../core/rbac";
import type { MockDb } from "../core/tables";

export const DEMO_OTP = "123456";

const COUNTRY_CODES = (
  "AE AR AT AU BD BE BR CA CH CL CN CO CZ DE DK EG ES FI FR GB GR HK HU ID IE IL IN IT JP KE KR LK MX MY NG NL NO NP NZ PE PH PK PL PT QA RO SA SE SG TH TR TW UA US VN ZA"
).split(" ");
const LANGUAGE_CODES = "ar bn de en es fr gu hi id it ja kn ko ml mr nl pa pl pt ru sv ta te th tr uk ur vi zh".split(" ");
const RTL = new Set(["ar", "ur", "he", "fa"]);

function displayNames(type: "region" | "language" | "currency", locale = "en") {
  try {
    return new Intl.DisplayNames([locale], { type });
  } catch {
    return null;
  }
}

function tzOffset(zone: string) {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    return part === "GMT" ? "+00:00" : (part?.replace("GMT", "") ?? "+00:00");
  } catch {
    return "+00:00";
  }
}

const reference = {
  countries: () => {
    const dn = displayNames("region");
    return COUNTRY_CODES.map((code) => ({ code, name: dn?.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
  },
  timezones: () => {
    const zones: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC", "Asia/Kolkata", "Europe/London", "America/New_York"];
    return zones
      .map((code) => {
        const offset = tzOffset(code);
        return { code, offset, label: `(UTC${offset}) ${code.replace(/_/g, " ")}` };
      })
      .sort((a, b) => a.offset.localeCompare(b.offset) || a.code.localeCompare(b.code));
  },
  currencies: () => {
    const dn = displayNames("currency");
    const codes = "AED AUD BDT BRL CAD CHF CNY EUR GBP HKD IDR INR JPY KES KRW LKR MXN MYR NGN NPR NZD PHP PKR QAR SAR SEK SGD THB TRY USD VND ZAR".split(" ");
    return codes.map((code) => {
      let symbol = code;
      try {
        symbol = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
      } catch {
        // keep the code
      }
      return { code, name: dn?.of(code) ?? code, symbol };
    });
  },
  languages: () => {
    const dn = displayNames("language");
    return LANGUAGE_CODES.map((code) => ({ code, name: dn?.of(code) ?? code, nativeName: displayNames("language", code)?.of(code) ?? code, rtl: RTL.has(code) })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  },
};

/** A rough strength score with the same checks the API reports. */
export function passwordStrength(password: string, email?: string): PasswordStrengthResponse {
  const checks = {
    minLength: password.length >= 8,
    maxLength: password.length <= 128,
    lowercase: /[a-z]/.test(password),
    uppercase: /[A-Z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
    notCommon: !/^(password|123456|qwerty|letmein|admin)/i.test(password),
    notContainsEmail: !email || !password.toLowerCase().includes(email.split("@")[0]!.toLowerCase()),
  };
  const passed = Object.values(checks).filter(Boolean).length;
  const score = (password.length < 8 ? Math.min(1, passed - 6) : Math.min(4, Math.max(0, passed - 4 + (password.length >= 14 ? 1 : 0)))) as PasswordStrengthResponse["score"];
  const s = Math.max(0, score) as PasswordStrengthResponse["score"];
  const labels = ["very-weak", "weak", "fair", "strong", "very-strong"] as const;
  return {
    score: s,
    label: labels[s],
    valid: Object.values(checks).every(Boolean),
    checks,
    feedback: { warning: checks.notCommon ? null : "This is a very common password.", suggestions: s < 3 ? ["Add another word or two. Uncommon words are better."] : [] },
    entropyBits: Math.round(password.length * 4.2),
  };
}

function requireNewPassword(password: unknown, email?: string) {
  if (typeof password !== "string" || !passwordStrength(password, email).valid)
    throw badRequest("Use at least 8 characters with upper and lower case letters, a number and a symbol.", "WEAK_PASSWORD");
}

/** Pending sign-ups: email → code (always DEMO_OTP in development). */
const otpInfo = () => ({ expiresInSeconds: 600, resendAvailableInSeconds: 30 });

/** Create an organization owned by `userId` (onboarding wizard, "New organization"). */
export function createOrganization(db: MockDb, userId: string, body: { name?: string; slug?: string; size?: Organization["size"]; industry?: string }): Organization {
  const name = body.name?.trim();
  if (!name || name.length < 2) throw badRequest("Organization name must be at least 2 characters.");
  const slug = slugify(body.slug || name);
  if (db.organizations.some((o) => o.slug === slug)) throw conflict("That URL is already taken. Try another one.", "SLUG_TAKEN");
  const now = nowIso();
  const id = uid("org");
  db.organizations.push({ id, name, slug, size: body.size ?? null, industry: body.industry ?? null, logoUrl: null, primaryColor: "#2563eb", planKey: "free", createdAt: now, updatedAt: now });
  db.memberships.push({
    id: uid("mem"),
    organizationId: id,
    userId,
    role: "OWNER",
    status: "ACTIVE",
    jobTitle: null,
    departmentId: null,
    customRoleIds: [],
    allow: [],
    deny: [],
    invitedById: null,
    invitationExpiresAt: null,
    joinedAt: now,
    deactivatedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return { id, name, slug, size: body.size ?? null, industry: body.industry ?? null, role: "OWNER", permissions: [...DEFAULT_ROLE_PERMISSIONS.OWNER], createdAt: now };
}

function routes(r: Router) {
  /* ── session ───────────────────────────────────────────────────────── */
  r.post(
    "/auth/login",
    ({ db, body }) => {
      const result = signIn(db, String(body.email ?? ""), String(body.password ?? ""), body.rememberMe !== false);
      if (result.ok) return result.auth;
      const messages = {
        INVALID_CREDENTIALS: "Incorrect email or password.",
        EMAIL_NOT_VERIFIED: "Verify your email address to sign in.",
        ACCOUNT_DISABLED: "This account has been deactivated. Contact your administrator.",
      } as const;
      throw new MockHttpError(result.code === "ACCOUNT_DISABLED" ? 403 : 401, result.code, messages[result.code]);
    },
    { public: true },
  );

  r.get("/auth/me", ({ db }): MeResponse => {
    const me = currentProfile(db);
    if (!me) throw unauthorized();
    return me;
  });

  r.post(
    "/auth/logout",
    ({ db }) => {
      signOut(db);
      return { success: true };
    },
    { public: true },
  );

  r.get("/auth/oauth/providers", () => ({ providers: [] }), { public: true });

  r.post("/auth/password-strength", ({ body }) => passwordStrength(String(body.password ?? ""), body.email), { public: true });

  /* ── sign-up ───────────────────────────────────────────────────────── */
  r.post(
    "/auth/register",
    ({ db, body }) => {
      const email = String(body.email ?? "").trim().toLowerCase();
      const name = String(body.name ?? "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Enter a valid email address.");
      if (name.length < 2) throw badRequest("Enter your full name.");
      requireNewPassword(body.password, email);
      const existing = findAccount(db, email);
      if (existing?.emailVerified) throw conflict("An account with this email already exists. Sign in instead.", "EMAIL_TAKEN");
      const now = nowIso();
      const [first, ...rest] = name.split(" ");
      const account = existing ?? {
        id: uid("usr"),
        email,
        name,
        firstName: first ?? name,
        lastName: rest.join(" ") || null,
        avatarUrl: null,
        phone: null,
        password: String(body.password),
        emailVerified: false,
        mfaEnabled: false,
        appRole: null,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      if (!existing) db.accounts.push(account);
      const { password: _p, ...user } = account;
      return { user: { ...user, hasPassword: true }, verificationRequired: true, otp: otpInfo() };
    },
    { public: true },
  );

  r.post(
    "/auth/verify-email",
    ({ db, body }) => {
      const account = findAccount(db, String(body.email ?? ""));
      if (!account) throw badRequest("We couldn't find a sign-up for this email.", "OTP_INVALID");
      if (String(body.code) !== DEMO_OTP) throw badRequest(`That code is incorrect. In development the code is ${DEMO_OTP}.`, "OTP_INVALID");
      account.emailVerified = true;
      return startSession(db, account, true);
    },
    { public: true },
  );

  r.post("/auth/resend-otp", () => ({ message: `Code sent. In development the code is ${DEMO_OTP}.`, ...otpInfo() }), { public: true });

  r.post(
    "/auth/forgot-password",
    ({ body }) => ({
      message: `If that account exists, we've sent a reset link. Development: no email is sent; open /reset-password?token=${encodeURIComponent(String(body.email ?? "").trim().toLowerCase())}`,
    }),
    { public: true },
  );

  r.post(
    "/auth/reset-password",
    ({ db, body }) => {
      // Development: the reset token is the account's email address (see /auth/forgot-password).
      const account = findAccount(db, String(body.token ?? ""));
      if (!account) throw badRequest("This reset link is invalid or has expired.", "RESET_TOKEN_INVALID");
      requireNewPassword(body.password, account.email);
      account.password = String(body.password);
      account.updatedAt = nowIso();
      return { message: "Password updated." };
    },
    { public: true },
  );

  /* ── reference data ────────────────────────────────────────────────── */
  r.get("/reference/countries", reference.countries, { public: true });
  r.get("/reference/timezones", reference.timezones, { public: true });
  r.get("/reference/currencies", reference.currencies, { public: true });
  r.get("/reference/languages", reference.languages, { public: true });

  /* ── organizations ─────────────────────────────────────────────────── */
  r.post("/organizations", ({ db, user, body }) => createOrganization(db, user.id, body));

  r.get("/organizations", ({ db, user }) =>
    db.memberships
      .filter((m) => m.userId === user.id && m.status === "ACTIVE")
      .flatMap((m) => {
        const o = db.organizations.find((x) => x.id === m.organizationId);
        return o ? [{ id: o.id, name: o.name, slug: o.slug, size: o.size, industry: o.industry, role: m.role, permissions: [], createdAt: o.createdAt }] : [];
      }),
  );
}

const mockModule: MockModule = {
  name: "auth",
  seed: (db) => {
    // A little sign-in history for the demo accounts (account-level activity).
    const names = db.accounts.slice(0, 4);
    names.forEach((a, i) =>
      [1, 3, 6].forEach((d) =>
        db.activity.push({
          id: uid("act"),
          organizationId: null,
          userId: a.id,
          category: "AUTH",
          action: "auth.login",
          description: "signed in with password",
          actor: { type: "user", user: { id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl }, apiKeyId: null, label: a.email },
          target: null,
          ip: i % 2 ? "49.205.112.18" : "103.21.58.77",
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
          browser: "Chrome on Windows",
          scope: "account",
          metadata: { method: "password" },
          createdAt: daysAgo(d + i, i * 2),
        }),
      ),
    );
  },
  routes,
};

/** True while a mock session is stored (used by the auth adapter). */
export const hasMockSession = () => readSession() !== null;

export { mockModule as module };
