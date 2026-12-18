import { z } from "zod";
import { optionalText, requiredName } from "@/shared/models/schemas/common";

export const EXPIRY_OPTIONS = [
  { value: "keep", label: "Keep current expiry" },
  { value: "never", label: "Never expires" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "custom", label: "Custom date" },
] as const;

export type ExpiryChoice = (typeof EXPIRY_OPTIONS)[number]["value"];

const expiryFields = {
  expiry: z.enum(["keep", "never", "7", "30", "90", "365", "custom"]),
  expiresOn: z.string().optional(),
};

const futureDate = (v: { expiry: ExpiryChoice; expiresOn?: string }) =>
  v.expiry !== "custom" || (!!v.expiresOn && new Date(`${v.expiresOn}T23:59:59`).getTime() > Date.now());

/** Organization API key / personal access token form (same rules as the API). Tokens need at least one scope. */
export const makeApiKeySchema = (requireScopes = false) =>
  z
    .object({
      name: requiredName(2, 80),
      description: optionalText(500),
      scopes: z
        .array(z.string())
        .min(requireScopes ? 1 : 0, "Pick at least one scope")
        .max(200, "Use at most 200 scopes"),
      ...expiryFields,
    })
    .refine(futureDate, { path: ["expiresOn"], message: "Pick a date in the future" });

export const apiKeySchema = makeApiKeySchema();

export type ApiKeyInput = z.input<typeof apiKeySchema>;
export type ApiKeyValues = z.output<typeof apiKeySchema>;

/**
 * Expiry choice → API value: ISO string, `null` (no expiry) or `undefined` (leave unchanged).
 * Custom dates expire at the end of that day, local time.
 */
export function expiryToIso(expiry: ExpiryChoice, expiresOn?: string): string | null | undefined {
  if (expiry === "keep") return undefined;
  if (expiry === "never") return null;
  if (expiry === "custom") return new Date(`${expiresOn}T23:59:59`).toISOString();
  return new Date(Date.now() + Number(expiry) * 86_400_000).toISOString();
}
