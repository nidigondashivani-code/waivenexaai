import { z } from "zod";
import { optionalText, requiredName, uuidOrNull } from "@/shared/models/schemas/common";

export const teamSchema = z.object({
  name: requiredName(2, 80),
  description: optionalText(500),
  departmentId: uuidOrNull,
  managerUserId: uuidOrNull,
  memberIds: z.array(z.string().min(1)).max(500).optional(),
});

export type TeamInput = z.input<typeof teamSchema>;
export type TeamValues = z.output<typeof teamSchema>;
