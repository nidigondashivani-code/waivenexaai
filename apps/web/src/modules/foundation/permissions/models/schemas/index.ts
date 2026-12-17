import { z } from "zod";
import { optionalText, requiredName } from "@/shared/models/schemas/common";

/** Same rule as the API (rbac.ts PERMISSION_KEY_PATTERN). */
export const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

export const customPermissionSchema = z.object({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(PERMISSION_KEY_PATTERN, 'Use "<resource>:<action>" with lower-case letters, digits and dashes, e.g. reports:approve'),
  name: requiredName(2, 80),
  module: requiredName(2, 60),
  description: optionalText(500),
});

export type CustomPermissionInput = z.input<typeof customPermissionSchema>;
export type CustomPermissionValues = z.output<typeof customPermissionSchema>;
