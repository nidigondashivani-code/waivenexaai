import { z } from "zod";
import { hexColor, optionalText, requiredName } from "@/shared/models/schemas/common";

export const roleSchema = z.object({
  name: requiredName(2, 60),
  description: optionalText(500),
  color: hexColor,
  permissions: z.array(z.string()).max(500),
});

export type RoleInput = z.input<typeof roleSchema>;
export type RoleValues = z.output<typeof roleSchema>;

export const ROLE_COLORS = ["#2563EB", "#7C3AED", "#DB2777", "#DC2626", "#EA580C", "#CA8A04", "#16A34A", "#0D9488", "#0891B2", "#475569"];
