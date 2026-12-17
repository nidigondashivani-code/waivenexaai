import { z } from "zod";
import { optionalText, requiredName } from "@/shared/models/schemas/common";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Mirrors the API: absolute https URL (http only on loopback), no fragment, no wildcard. Returns an error or null. */
export function redirectUriError(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Enter an absolute URL, e.g. https://app.example.com/callback";
  }
  if (raw.includes("*")) return "Wildcards are not allowed";
  if (url.hash) return "Remove the #fragment";
  if (url.username || url.password) return "Remove the credentials from the URL";
  if (url.protocol === "http:" && !LOOPBACK.has(url.hostname)) return "Use https:// (http is only allowed for localhost)";
  if (url.protocol !== "https:" && url.protocol !== "http:") return "Use https://";
  return null;
}

export const oauthAppSchema = z.object({
  name: requiredName(2, 80),
  description: optionalText(500),
  homepageUrl: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a full URL starting with https://")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  redirectUris: z
    .array(z.string())
    .min(1, "Add at least one redirect URI")
    .max(10, "Use at most 10 redirect URIs")
    .refine((list) => list.every((u) => redirectUriError(u) === null), "Fix the invalid redirect URIs"),
  scopes: z.array(z.string()).max(200),
});

export type OAuthAppInput = z.input<typeof oauthAppSchema>;
export type OAuthAppValues = z.output<typeof oauthAppSchema>;
