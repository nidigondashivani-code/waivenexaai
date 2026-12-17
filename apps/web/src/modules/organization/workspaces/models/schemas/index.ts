import { z } from "zod";
import { hexColor, optionalText } from "@/shared/models/schemas/common";

const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, "3-48 lowercase letters, digits or hyphens")
  .or(z.literal(""))
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const icon = z
  .string()
  .trim()
  .max(32, "Use 32 characters or fewer")
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const workspaceSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(100, "Use 100 characters or fewer"),
  slug,
  description: optionalText(500),
  color: hexColor,
  icon,
  memberIds: z.array(z.string().min(1)).max(500).optional(),
});
export type WorkspaceInput = z.input<typeof workspaceSchema>;
export type WorkspaceValues = z.output<typeof workspaceSchema>;

export const PREFERENCE_KEY = /^[a-zA-Z][\w.-]{0,63}$/;

export const workspaceSettingsSchema = z.object({
  timezone: z.string().nullable().optional(),
  defaultLanguage: z.string().nullable().optional(),
  color: hexColor,
  icon,
  allowMemberInvites: z.boolean(),
});
export type WorkspaceSettingsInput = z.input<typeof workspaceSettingsSchema>;
export type WorkspaceSettingsValues = z.output<typeof workspaceSettingsSchema>;
