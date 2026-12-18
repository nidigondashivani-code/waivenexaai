import type { UserSummary } from "@/shared/models/types";

export type StorageCategory = "DOCUMENT" | "IMAGE" | "VOICE" | "VIDEO" | "KNOWLEDGE" | "EXPORT" | "OTHER";

export const STORAGE_CATEGORIES: StorageCategory[] = ["DOCUMENT", "IMAGE", "VOICE", "VIDEO", "KNOWLEDGE", "EXPORT", "OTHER"];

export const STORAGE_CATEGORY_LABELS: Record<StorageCategory, string> = {
  DOCUMENT: "Documents",
  IMAGE: "Images",
  VOICE: "Voice recordings",
  VIDEO: "Videos",
  KNOWLEDGE: "Knowledge base",
  EXPORT: "Exports",
  OTHER: "Other",
};

export interface StoredFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: StorageCategory;
  checksum: string;
  workspaceId: string | null;
  uploadedBy: UserSummary | null;
  /** Inline preview is available (png / jpeg / gif / webp / avif). */
  previewable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StorageUsage {
  usedBytes: number;
  fileCount: number;
  quotaBytes: number;
  planKey: string;
  maxUploadBytes: number;
  /** All seven categories, fixed order. */
  categories: { category: StorageCategory; bytes: number; count: number }[];
}
