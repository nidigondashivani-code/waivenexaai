import { z } from "zod";

/** Reusable Zod building blocks for Foundation forms (match the API's validation). */
export const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const requiredName = (min = 2, max = 80) =>
  z.string().trim().min(min, `Use at least ${min} characters`).max(max, `Use ${max} characters or fewer`);

export const email = z.string().trim().toLowerCase().email("Enter a valid email address");

export const phoneE164 = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +919876543210")
  .or(z.literal(""))
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #2563EB");

export const url = z.string().trim().url("Enter a full URL starting with https://");

/** An id (UUID from the API; readable ids in the mock seed). The server validates it. */
export const uuidOrNull = z.string().min(1).nullable().optional();
