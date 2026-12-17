import { z } from "zod";
import { optionalText } from "@/shared/models/schemas/common";

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
const RESERVED = new Set(["host", "content-length", "content-type", "user-agent", "transfer-encoding", "connection", "expect", "upgrade", "te", "trailer"]);

export const headerRow = z.object({ name: z.string().trim(), value: z.string() });

/** Webhook endpoint form (mirrors the API's validation; the API also checks the URL's network target). */
export const webhookSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2000, "Use 2000 characters or fewer")
    .url("Enter a full URL, e.g. https://example.com/webhooks")
    .refine((v) => /^https?:\/\//i.test(v), "Use an https:// URL"),
  description: optionalText(500),
  events: z.array(z.string()).min(1, "Pick at least one event, or all events"),
  status: z.enum(["ACTIVE", "PAUSED", "DISABLED"]),
  maxAttempts: z.number({ message: "Enter a number" }).int().min(1, "At least 1").max(20, "At most 20"),
  backoff: z.enum(["FIXED", "LINEAR", "EXPONENTIAL"]),
  backoffBaseSeconds: z.number({ message: "Enter a number" }).int().min(5, "At least 5 seconds").max(3600, "At most 3600 seconds"),
  timeoutMs: z.number({ message: "Enter a number" }).int().min(1000, "At least 1000 ms").max(30000, "At most 30000 ms"),
  headers: z
    .array(headerRow)
    .max(20, "Use at most 20 headers")
    .superRefine((rows, ctx) => {
      rows.forEach((r, i) => {
        if (!r.name && !r.value) return;
        const lower = r.name.toLowerCase();
        if (!HEADER_NAME.test(r.name)) ctx.addIssue({ code: "custom", path: [i], message: `"${r.name || "(empty)"}" is not a valid header name` });
        else if (RESERVED.has(lower) || lower.startsWith("x-waivenexa-")) ctx.addIssue({ code: "custom", path: [i], message: `"${r.name}" is set by the platform` });
        else if (/[\r\n]/.test(r.value) || r.value.length > 1000) ctx.addIssue({ code: "custom", path: [i], message: `The value of "${r.name}" must be one line, up to 1000 characters` });
      });
    }),
});

export type WebhookInput = z.input<typeof webhookSchema>;
export type WebhookValues = z.output<typeof webhookSchema>;

export const headersToRecord = (rows: { name: string; value: string }[]) =>
  Object.fromEntries(rows.filter((r) => r.name.trim()).map((r) => [r.name.trim(), r.value]));
export const recordToHeaders = (h: Record<string, string> | undefined) => Object.entries(h ?? {}).map(([name, value]) => ({ name, value }));
