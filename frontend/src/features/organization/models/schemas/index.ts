import { z } from "zod";
import { hexColor, optionalText, phoneE164 } from "@/shared/models/schemas/common";

const nullableText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .refine((v) => v === "" || v.length >= min, `Use at least ${min} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const profileSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(100, "Use 100 characters or fewer"),
  slug: z.string().trim().regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, "3-48 lowercase letters, digits or hyphens"),
  legalName: nullableText(1, 200),
  industry: nullableText(1, 100),
  size: z.enum(["SIZE_1_10", "SIZE_11_50", "SIZE_51_200", "SIZE_201_1000", "SIZE_1001_PLUS"]).nullable().optional(),
  website: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a full URL starting with https://")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  description: optionalText(1000),
});
export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileValues = z.output<typeof profileSchema>;

export const brandingSchema = z.object({
  primaryColor: hexColor,
  secondaryColor: hexColor,
  accentColor: hexColor,
  fontFamily: nullableText(1, 100),
  emailFooter: optionalText(1000),
});
export type BrandingInput = z.input<typeof brandingSchema>;
export type BrandingValues = z.output<typeof brandingSchema>;

export const localizationSchema = z
  .object({
    country: z.string().nullable().optional(),
    timezone: z.string().min(1, "Choose a time zone"),
    currency: z.string().min(3, "Choose a currency"),
    languages: z.array(z.string()).min(1, "Enable at least one language").max(20, "Enable at most 20 languages"),
    defaultLanguage: z.string().min(1, "Choose the default language"),
  })
  .refine((v) => v.languages.includes(v.defaultLanguage), { path: ["defaultLanguage"], message: "The default language must be one of the enabled languages" });
export type LocalizationInput = z.input<typeof localizationSchema>;
export type LocalizationValues = z.output<typeof localizationSchema>;

export const holidaySchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use 100 characters or fewer"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  recurring: z.boolean().optional(),
  description: optionalText(500),
});
export type HolidayInput = z.input<typeof holidaySchema>;
export type HolidayValues = z.output<typeof holidaySchema>;

export const locationSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(100, "Use 100 characters or fewer"),
  addressLine1: z.string().trim().min(1, "Enter the street address").max(200),
  addressLine2: optionalText(200),
  city: z.string().trim().min(1, "Enter the city").max(100),
  region: optionalText(100),
  postalCode: optionalText(20),
  country: z.string({ error: "Choose a country" }).min(2, "Choose a country"),
  timezone: z.string().nullable().optional(),
  phone: phoneE164,
  isPrimary: z.boolean().optional(),
});
export type LocationInput = z.input<typeof locationSchema>;
export type LocationValues = z.output<typeof locationSchema>;
