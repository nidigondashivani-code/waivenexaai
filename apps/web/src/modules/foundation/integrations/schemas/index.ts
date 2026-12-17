import { z } from "zod";
import type { IntegrationField } from "../types";

const isUrl = (v: string) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};
const isEmail = (v: string) => z.string().email().safeParse(v).success;

function fieldSchema(f: IntegrationField, keepStoredSecret: boolean) {
  const required = f.required && !(f.secret && keepStoredSecret);
  return z
    .string()
    .trim()
    .max(4096, "Use 4096 characters or fewer")
    .refine((v) => !required || v.length > 0, `${f.label} is required`)
    .refine((v) => f.type !== "url" || v === "" || isUrl(v), "Enter a full URL starting with https://")
    .refine((v) => f.type !== "email" || v === "" || isEmail(v), "Enter a valid email address");
}

/**
 * Connect / update-credentials form, built from the provider's field list. When a connection already
 * has credentials, secret fields may be left blank to keep the stored value (the API does the same).
 */
export function connectSchema(fields: IntegrationField[], keepStoredSecrets: boolean) {
  const shape: Record<string, ReturnType<typeof fieldSchema>> = {};
  for (const f of fields) shape[f.key] = fieldSchema(f, keepStoredSecrets);
  return z.object({
    accountLabel: z.string().trim().max(120, "Use 120 characters or fewer").optional(),
    fields: z.object(shape),
  });
}

export type ConnectSchema = ReturnType<typeof connectSchema>;
export type ConnectInput = z.input<ConnectSchema>;
export type ConnectValues = z.output<ConnectSchema>;

/** Drops blank values: blank secrets keep the stored value, blank optional fields are not sent. */
export function compactFields(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
}
