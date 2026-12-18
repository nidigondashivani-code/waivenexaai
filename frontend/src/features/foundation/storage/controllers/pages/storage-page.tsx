import * as React from "react";
import { Badge, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, toast } from "@wavenexa/ui";
import {
  Download,
  Eye,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  HardDrive,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DataTable, FileUpload, PageShell, SectionCard, TimeAgo, UserCell, formatBytes, useCan, useConfirm, useListState, useOrg, type DataTableColumn, lazyOverlay } from "@/shared";
import { useStorageFiles, useStorageMutations, useStorageUsage } from "@/features/foundation/storage/services/api";
import { STORAGE_CATEGORIES, STORAGE_CATEGORY_LABELS, type StorageCategory, type StoredFile } from "@/features/foundation/storage/models/types";
import { StorageUsageOverview } from "@/features/foundation/storage/views/components/storage-usage";

const FilePreviewDialog = lazyOverlay(() => import("@/features/foundation/storage/views/components/file-preview").then((m) => m.FilePreviewDialog), (p) => !!p.file);

function mimeIcon(mime: string, name: string): LucideIcon {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("image/")) return FileImage;
  if (mime.startsWith("audio/")) return FileAudio;
  if (mime.startsWith("video/")) return FileVideo;
  if (mime.includes("spreadsheet") || mime.includes("excel") || mime === "text/csv" || ["csv", "xls", "xlsx"].includes(ext)) return FileSpreadsheet;
  if (mime.includes("zip") || mime.includes("compressed") || mime.includes("tar") || ["zip", "gz", "tgz", "rar", "7z"].includes(ext)) return FileArchive;
  if (mime.includes("json") || mime.includes("xml") || mime.includes("javascript") || ["json", "xml", "yaml", "yml"].includes(ext)) return FileCode;
  if (mime.startsWith("text/") || mime.includes("pdf") || mime.includes("word") || mime.includes("document") || mime.includes("presentation")) return FileText;
  return File;
}

const AUTO = "__auto";

/** Storage: usage and quota, uploads, and the organization's file library. */
export function StoragePage() {
  const { api } = useOrg();
  const list = useListState({ sort: "createdAt", order: "desc" });
  const { data, isLoading, isFetching, error, refetch } = useStorageFiles(list.query);
  const usage = useStorageUsage();
  const { upload, remove } = useStorageMutations();
  const confirm = useConfirm();
  const canUpload = useCan("storage:create");
  const canDelete = useCan("storage:delete");
  const [preview, setPreview] = React.useState<StoredFile | null>(null);
  const [uploadCategory, setUploadCategory] = React.useState<StorageCategory | undefined>();

  const downloadFile = (f: StoredFile) =>
    api.download(`/storage/files/${f.id}/download`, f.name).catch((err: Error) => toast.error("Download failed", { description: err.message }));

  const full = !!usage.data && usage.data.quotaBytes > 0 && usage.data.usedBytes >= usage.data.quotaBytes;

  const columns: DataTableColumn<StoredFile>[] = [
    {
      id: "name",
      header: "Name",
      sortField: "name",
      cell: (f) => {
        const Icon = mimeIcon(f.mimeType, f.name);
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="max-w-[18rem] truncate font-semibold" title={f.name}>
                {f.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">{f.mimeType}</p>
            </div>
          </div>
        );
      },
    },
    {
      id: "category",
      header: "Category",
      cell: (f) => (
        <Badge variant="secondary" size="sm">
          {STORAGE_CATEGORY_LABELS[f.category] ?? f.category}
        </Badge>
      ),
      hideOnMobile: true,
    },
    { id: "size", header: "Size", sortField: "size", cell: (f) => formatBytes(f.size), className: "tabular-nums whitespace-nowrap" },
    { id: "uploadedBy", header: "Uploaded by", cell: (f) => <UserCell user={f.uploadedBy} />, hideOnMobile: true },
    { id: "createdAt", header: "Uploaded", sortField: "createdAt", cell: (f) => <TimeAgo value={f.createdAt} />, hideOnMobile: true },
  ];

  return (
    <PageShell title="Storage" description="Files your organization has uploaded, how much space they use and your plan's quota." icon={<HardDrive />} permission="storage:read">
      <StorageUsageOverview />

      {canUpload && (
        <SectionCard
          title="Upload files"
          description="Files are scanned for type, checksummed and stored privately to your organization."
          action={
            <Select value={uploadCategory ?? AUTO} onValueChange={(v) => setUploadCategory(v === AUTO ? undefined : (v as StorageCategory))}>
              <SelectTrigger size="sm" className="w-44" aria-label="Category for new uploads">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>Detect category</SelectItem>
                {STORAGE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {STORAGE_CATEGORY_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        >
          {usage.isLoading ? (
            <Skeleton className="h-36 w-full rounded-2xl" />
          ) : (
            <FileUpload
              maxSize={usage.data?.maxUploadBytes}
              disabled={full}
              onUpload={(file) => upload.mutateAsync({ file, category: uploadCategory })}
              hint={
                full
                  ? "Storage is full. Delete files to free up space."
                  : usage.data
                    ? `Up to ${formatBytes(usage.data.maxUploadBytes)} per file · ${formatBytes(Math.max(0, usage.data.quotaBytes - usage.data.usedBytes))} available`
                    : undefined
              }
            />
          )}
        </SectionCard>
      )}

      <DataTable
        label="Files"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(f) => f.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        searchPlaceholder="Search files"
        filters={[{ id: "category", label: "Categories", options: STORAGE_CATEGORIES.map((c) => ({ value: c, label: STORAGE_CATEGORY_LABELS[c] })) }]}
        rowActions={[
          { label: "Preview", icon: <Eye />, onSelect: setPreview, hidden: (f) => !f.previewable },
          { label: "Download", icon: <Download />, onSelect: downloadFile },
          {
            label: "Delete",
            icon: <Trash2 />,
            destructive: true,
            separator: true,
            hidden: () => !canDelete,
            onSelect: (f) =>
              confirm({
                title: `Delete ${f.name}?`,
                description: `This permanently removes the file and frees ${formatBytes(f.size)}. Anything linking to it will stop working.`,
                confirmLabel: "Delete file",
                destructive: true,
                onConfirm: () => remove.mutateAsync(f),
              }),
          },
        ]}
        emptyState={
          <div className="grid justify-items-center gap-2 py-10 text-center">
            <HardDrive className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">No files yet</p>
            <p className="text-sm text-muted-foreground">{canUpload ? "Upload your first file above." : "Files your team uploads appear here."}</p>
          </div>
        }
      />

      <FilePreviewDialog file={preview} onClose={() => setPreview(null)} onDownload={downloadFile} />
    </PageShell>
  );
}
