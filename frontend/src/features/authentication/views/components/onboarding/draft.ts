import * as React from "react";
import type { OrganizationSize } from "@/services/api/types";

export type WizardStep = 1 | 2 | 3 | 4;

export interface OnboardingDraft {
  step: WizardStep;
  organization: { name: string; slug: string; slugEdited: boolean; size: OrganizationSize | ""; industry: string };
  region: { country: string; timezone: string; currency: string; language: string };
  workspace: { name: string };
  /** What the launch step has already created, so a retry (or a reload) never creates anything twice. */
  created: { organizationId?: string; regionApplied?: boolean; workspaceId?: string };
}

const STORAGE_KEY = "wn_onboarding_draft";

/** Most common currencies by country; anything else starts on USD and can be changed. */
const CURRENCY_BY_COUNTRY: Record<string, string> = {
  US: "USD", IN: "INR", GB: "GBP", AE: "AED", SA: "SAR", AU: "AUD", CA: "CAD", SG: "SGD", JP: "JPY", BR: "BRL", MX: "MXN",
  ZA: "ZAR", NG: "NGN", ID: "IDR", MY: "MYR", PH: "PHP", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", NZ: "NZD",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", BE: "EUR", AT: "EUR", PT: "EUR", FI: "EUR", GR: "EUR",
};

export const currencyForCountry = (country: string) => CURRENCY_BY_COUNTRY[country] ?? "USD";

/** Sensible regional defaults from the browser, before the user picks anything. */
function browserRegion(): OnboardingDraft["region"] {
  const locale = typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";
  const [language = "en", region = ""] = locale.split("-");
  const country = /^[A-Z]{2}$/.test(region.toUpperCase()) ? region.toUpperCase() : "";
  const timezone = typeof Intl === "undefined" ? "UTC" : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return { country, timezone, currency: currencyForCountry(country), language: language.toLowerCase() };
}

function emptyDraft(): OnboardingDraft {
  return {
    step: 1,
    organization: { name: "", slug: "", slugEdited: false, size: "", industry: "" },
    region: browserRegion(),
    workspace: { name: "" },
    created: {},
  };
}

function readDraft(): OnboardingDraft {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return { ...emptyDraft(), ...(JSON.parse(raw) as OnboardingDraft) };
  } catch {
    // Corrupt or unavailable storage: start fresh.
  }
  return emptyDraft();
}

/** Starts a fresh draft for a new sign-up, with the organization name they entered on the form. */
export function seedOnboardingDraft(organizationName: string) {
  const draft = emptyDraft();
  draft.organization.name = organizationName;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage unavailable: the wizard asks for the name again.
  }
}

/**
 * Wizard state, kept in sessionStorage so a reload mid-setup resumes where the user was
 * (including which resources were already created). Cleared once the workspace launches.
 */
export function useOnboardingDraft() {
  const [draft, setDraft] = React.useState<OnboardingDraft | null>(null);

  React.useEffect(() => setDraft(readDraft()), []);

  React.useEffect(() => {
    if (draft) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  }, [draft]);

  const update = React.useCallback((patch: (d: OnboardingDraft) => Partial<OnboardingDraft>) => {
    setDraft((d) => (d ? { ...d, ...patch(d) } : d));
  }, []);

  const clear = React.useCallback(() => sessionStorage.removeItem(STORAGE_KEY), []);

  return { draft, update, clear };
}
