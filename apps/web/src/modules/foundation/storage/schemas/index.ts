import { z } from "zod";
import { STORAGE_CATEGORIES } from "../types";

/** Optional fields sent with an upload (`category` overrides the server's detection). */
export const uploadOptionsSchema = z.object({
  category: z.enum(STORAGE_CATEGORIES as [string, ...string[]]).optional(),
  workspaceId: z.string().min(1).optional(),
});

export type UploadOptions = z.infer<typeof uploadOptionsSchema>;
