import { z } from "zod";
import { optionalText } from "@/shared/models/schemas/common";

const ROLES = ["OWNER", "ADMIN", "MANAGER", "MEMBER", "VIEWER"] as const;

/** Organization-wide announcement (matches POST /notifications/announcements). */
export const announcementSchema = z.object({
  title: z.string().trim().min(2, "Use at least 2 characters").max(120, "Use 120 characters or fewer"),
  body: optionalText(1000),
  severity: z.enum(["INFO", "SUCCESS", "WARNING", "CRITICAL"]),
  link: z
    .string()
    .trim()
    .max(500, "Use 500 characters or fewer")
    .refine((v) => v === "" || (v.startsWith("/") && !v.startsWith("//")), "Use an in-app path starting with /, e.g. /dashboard/billing")
    .optional(),
  roles: z.array(z.enum(ROLES)).optional(),
});

export type AnnouncementInput = z.input<typeof announcementSchema>;
export type AnnouncementValues = z.output<typeof announcementSchema>;
