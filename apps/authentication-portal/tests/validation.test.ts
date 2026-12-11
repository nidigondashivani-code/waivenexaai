import { describe, expect, it } from "vitest";
import { emailFragments, estimateScore, passwordChecks, safeNext, slugify, validateEmail, validatePassword, validateSlug } from "@/lib/validation";

describe("validateEmail", () => {
  it("accepts normal addresses and rejects malformed ones", () => {
    expect(validateEmail("ada@example.com")).toBeNull();
    expect(validateEmail("  ada@example.co ")).toBeNull();
    expect(validateEmail("")).toMatch(/Enter your email/);
    expect(validateEmail("ada@")).toMatch(/valid email/);
    expect(validateEmail("ada@example")).toMatch(/valid email/);
  });
});

describe("password policy (mirrors the server)", () => {
  it("requires 10+ chars, mixed case, digit and symbol", () => {
    expect(validatePassword("")).toMatch(/Create a password/);
    expect(validatePassword("Short1!")).toMatch(/10 characters/);
    expect(validatePassword("alllowercase1!")).toMatch(/upper and lower/);
    expect(validatePassword("NoDigitsHere!")).toMatch(/number/);
    expect(validatePassword("NoSymbols123")).toMatch(/symbol/);
    expect(validatePassword("Violet-Harbor-73!")).toBeNull();
  });

  it("rejects passwords containing the email local part", () => {
    expect(emailFragments("avery.quinn@acme.io")).toEqual(expect.arrayContaining(["avery.quinn", "avery", "quinn"]));
    expect(passwordChecks("Quinn-Rocks-2026!", "avery.quinn@acme.io").notContainsEmail).toBe(false);
    expect(validatePassword("Quinn-Rocks-2026!", "avery.quinn@acme.io")).toMatch(/email/);
  });

  it("estimates a rising score", () => {
    expect(estimateScore("")).toBe(0);
    expect(estimateScore("abc")).toBeLessThanOrEqual(1);
    expect(estimateScore("Violet-Harbor-73!")).toBeGreaterThanOrEqual(3);
    expect(estimateScore("Quinn-Rocks-2026!", "quinn@acme.io")).toBeLessThanOrEqual(1);
  });
});

describe("slugs", () => {
  it("slugifies names", () => {
    expect(slugify("Acme Sales EMEA!")).toBe("acme-sales-emea");
    expect(slugify("  Café Ünïcode  ")).toBe("cafe-unicode");
  });
  it("validates slugs", () => {
    expect(validateSlug("acme")).toBeNull();
    expect(validateSlug("ab")).toMatch(/3 characters/);
    expect(validateSlug("bad--slug")).toMatch(/single dashes/);
  });
});

describe("safeNext (open-redirect guard)", () => {
  it("only allows same-origin relative paths", () => {
    expect(safeNext("/account?tab=1")).toBe("/account?tab=1");
    expect(safeNext("https://evil.com")).toBe("/account");
    expect(safeNext("//evil.com")).toBe("/account");
    expect(safeNext("/\\evil.com")).toBe("/account");
    expect(safeNext(null, "/x")).toBe("/x");
  });
});
