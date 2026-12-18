import { z } from "zod";
import { optionalText, requiredName, uuidOrNull } from "@/shared/models/schemas/common";

export const departmentSchema = z.object({
  name: requiredName(2, 80),
  description: optionalText(500),
  headUserId: uuidOrNull,
  memberIds: z.array(z.string().min(1)).max(500).optional(),
});

export type DepartmentInput = z.input<typeof departmentSchema>;
export type DepartmentValues = z.output<typeof departmentSchema>;
