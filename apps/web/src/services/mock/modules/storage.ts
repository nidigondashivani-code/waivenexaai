/**
 * Mock Storage (services/authentication-service/src/foundation/storage): file library, usage against
 * the plan quota, uploads, downloads and deletes. Only metadata is kept (the mock database lives in
 * localStorage); small text uploads and small images keep their content so downloads/previews work,
 * everything else downloads as a short placeholder.
 *
 * Table "files": FileRow (= API `StoredFile` minus `uploadedBy`/`previewable`, plus organizationId,
 * uploadedById and optional inline content). `storageUsedBytes(db, orgId)` sums it.
 */
import type { StorageCategory, StorageUsage, StoredFile } from "@/modules/foundation/storage/types";
import seedData from "../data/storage.json";
import { badRequest, daysAgo, file, MockHttpError, notFound, nowIso, paginate, prng, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import { userSummary } from "../core/views";
import { currentSubscription, getPlan } from "./billing";

export interface FileRow {
  id: string;
  organizationId: string;
  name: string;
  mimeType: string;
  size: number;
  category: StorageCategory;
  checksum: string;
  workspaceId: string | null;
  uploadedById: string | null;
  createdAt: string;
  updatedAt: string;
  /** Text of a small text upload, or a data URL of a small image upload. */
  content?: string | null;
}

const CATEGORIES: StorageCategory[] = ["DOCUMENT", "IMAGE", "VOICE", "VIDEO", "KNOWLEDGE", "EXPORT", "OTHER"];
const PREVIEWABLE = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_INLINE_TEXT = 64 * 1024;
const MAX_INLINE_IMAGE = 200 * 1024;
const GB = 1024 ** 3;
const BLOCKED = new Set(
  "exe msi bat cmd com scr pif cpl dll sys ps1 psm1 vbs vbe js jse wsf wsh hta jar sh bash app dmg pkg deb rpm apk lnk reg".split(" "),
);
const DOCUMENT_MIME = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.oasis.opendocument",
  "application/rtf",
  "text/plain",
  "text/markdown",
  "text/html",
];
const EXPORT_MIME = ["text/csv", "application/zip", "application/x-zip-compressed", "application/gzip", "application/json", "application/x-ndjson"];

export const filesTable = (db: MockDb) => table<FileRow>(db, "files");
export const storageUsedBytes = (db: MockDb, organizationId: string) => filesTable(db).reduce((t, f) => (f.organizationId === organizationId ? t + f.size : t), 0);

export function inferCategory(mimeType: string, fileName: string): StorageCategory {
  const mime = mimeType.toLowerCase();
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (mime.startsWith("image/")) return "IMAGE";
  if (mime.startsWith("audio/")) return "VOICE";
  if (mime.startsWith("video/")) return "VIDEO";
  if (EXPORT_MIME.includes(mime) || ["csv", "zip", "gz", "json", "ndjson"].includes(ext)) return "EXPORT";
  if (DOCUMENT_MIME.some((m) => mime.startsWith(m)) || ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "txt", "md", "rtf"].includes(ext)) return "DOCUMENT";
  return "OTHER";
}

function sanitizeFileName(raw: string): string {
  let name = (raw ?? "").split(/[\\/]/).pop() ?? "";
  name = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (name.length > 200) {
    const dot = name.lastIndexOf(".");
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : "";
    name = name.slice(0, 200 - ext.length) + ext;
  }
  return name || "file";
}

function fileView(db: MockDb, f: FileRow): StoredFile {
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    category: f.category,
    checksum: f.checksum,
    workspaceId: f.workspaceId,
    uploadedBy: userSummary(db, f.uploadedById),
    previewable: PREVIEWABLE.has(f.mimeType),
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

/** Quota in bytes from the organization's plan (null = unlimited). */
function quota(db: MockDb, organizationId: string) {
  const planKey = currentSubscription(db, organizationId).planKey;
  const gb = getPlan(planKey)?.limits.storageGb ?? 1;
  return { usedBytes: storageUsedBytes(db, organizationId), quotaBytes: gb === null ? null : gb * GB, planKey };
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha256(buf: ArrayBuffer): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)));
  } catch {
    // fall through
  }
  let h = 0x811c9dc5;
  const view = new Uint8Array(buf);
  for (let i = 0; i < view.length; i++) h = Math.imul(h ^ view[i]!, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0").repeat(8);
}

const isTextual = (mime: string, name: string) => /^text\//.test(mime) || /json|xml|csv|markdown/.test(mime) || /\.(txt|md|csv|json|ndjson|xml|log)$/i.test(name);

/** A believable stand-in for a seeded file's content. */
function placeholderContent(db: MockDb, f: FileRow): { name: string; content: string; type: string } {
  const by = userSummary(db, f.uploadedById)?.name ?? "WaiveNexa";
  if (f.content && !f.content.startsWith("data:")) return { name: f.name, content: f.content, type: f.mimeType };
  if (/csv/.test(f.mimeType) || f.name.endsWith(".csv")) {
    return {
      name: f.name,
      type: "text/csv",
      content: ["id,name,email,created_at", "1,Ananya Iyer,ananya@example.com,2026-11-02", "2,Rohan Mehta,rohan@example.com,2026-11-05", "3,Meera Krishnan,meera@example.com,2026-11-09"].join("\n"),
    };
  }
  if (/markdown|text\/plain/.test(f.mimeType)) {
    return { name: f.name, type: f.mimeType, content: `# ${f.name.replace(/\.[^.]+$/, "")}\n\nUploaded by ${by}.\n\nThis is sample content from the WaiveNexa demo workspace.\n` };
  }
  return {
    name: `${f.name}.txt`,
    type: "text/plain",
    content: `${f.name}\n${"-".repeat(Math.min(60, f.name.length))}\nType: ${f.mimeType}\nSize: ${f.size} bytes\nUploaded by: ${by}\nSHA-256: ${f.checksum}\n\nDemo mode stores file details only, so this placeholder replaces the original content.\n`,
  };
}

/** SVG preview: the uploaded image itself when we kept it, else a labelled placeholder. */
function previewSvg(f: FileRow): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  if (f.content?.startsWith("data:image/")) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><image href="${f.content}" x="0" y="0" width="1200" height="800" preserveAspectRatio="xMidYMid meet"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs><rect width="1200" height="675" fill="url(#g)"/><text x="600" y="320" font-family="system-ui,sans-serif" font-size="44" font-weight="700" fill="#fff" text-anchor="middle">${esc(f.name)}</text><text x="600" y="380" font-family="system-ui,sans-serif" font-size="24" fill="#e0f2fe" text-anchor="middle">Preview placeholder · WaiveNexa demo data</text></svg>`;
}

function requireFile(ctx: OrgContext): FileRow {
  const f = filesTable(ctx.db).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
  if (!f) throw notFound("File", "FILE_NOT_FOUND");
  return f;
}

function routes(r: Router) {
  r.org.get(
    "/storage/usage",
    (ctx): StorageUsage => {
      const { usedBytes, quotaBytes, planKey } = quota(ctx.db, ctx.organizationId);
      const rows = filesTable(ctx.db).filter((f) => f.organizationId === ctx.organizationId);
      const categories = CATEGORIES.map((category) => {
        const of = rows.filter((f) => f.category === category);
        return { category, bytes: of.reduce((t, f) => t + f.size, 0), count: of.length };
      });
      return {
        usedBytes,
        fileCount: rows.length,
        // The frontend type is a number; unlimited plans report 0 ("no quota").
        quotaBytes: quotaBytes ?? 0,
        planKey,
        maxUploadBytes: MAX_UPLOAD_BYTES,
        categories,
      };
    },
    { permission: "storage:read" },
  );

  r.org.get(
    "/storage/files",
    (ctx) => {
      const categories = qs.list(ctx.query, "category");
      const workspaceId = qs.str(ctx.query, "workspaceId");
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = filesTable(ctx.db).filter(
        (f) =>
          f.organizationId === ctx.organizationId &&
          (!categories.length || categories.includes(f.category)) &&
          (!workspaceId || f.workspaceId === workspaceId) &&
          (!search || f.name.toLowerCase().includes(search)),
      );
      const page = paginate(rows, ctx.query, {
        sorters: { createdAt: (f) => f.createdAt, name: (f) => f.name.toLowerCase(), size: (f) => f.size, category: (f) => f.category, updatedAt: (f) => f.updatedAt },
        defaultSort: "createdAt",
        defaultOrder: "desc",
      });
      return { ...page, items: page.items.map((f) => fileView(ctx.db, f)) };
    },
    { permission: "storage:read" },
  );

  r.org.get("/storage/files/:id", (ctx) => fileView(ctx.db, requireFile(ctx)), { permission: "storage:read" });

  r.org.get(
    "/storage/files/:id/download",
    (ctx) => {
      const f = requireFile(ctx);
      if (qs.bool(ctx.query, "inline") && PREVIEWABLE.has(f.mimeType)) return file(f.name.replace(/\.[^.]+$/, "") + ".svg", previewSvg(f), "image/svg+xml");
      const out = placeholderContent(ctx.db, f);
      return file(out.name, out.content, out.type);
    },
    { permission: "storage:read" },
  );

  r.org.post(
    "/storage/files",
    async (ctx) => {
      const upload = ctx.file;
      if (!upload) throw badRequest('Attach a file in the "file" field', "FILE_REQUIRED");
      const name = sanitizeFileName(upload.name);
      const ext = name.toLowerCase().split(".").pop() ?? "";
      if (name.includes(".") && BLOCKED.has(ext)) throw badRequest("Executable files and scripts cannot be uploaded", "FILE_TYPE_NOT_ALLOWED");
      if (upload.size <= 0) throw badRequest("The file is empty", "FILE_EMPTY");
      if (upload.size > MAX_UPLOAD_BYTES) throw new MockHttpError(413, "FILE_TOO_LARGE", `Files can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`, { maxBytes: MAX_UPLOAD_BYTES });
      const category = ctx.body.category as StorageCategory | undefined;
      if (category !== undefined && !CATEGORIES.includes(category)) throw badRequest("category is not valid");
      const workspaceId = (ctx.body.workspaceId as string | undefined) || null;
      if (workspaceId && !table<{ id: string; organizationId: string }>(ctx.db, "workspaces").some((w) => w.id === workspaceId && w.organizationId === ctx.organizationId)) {
        throw notFound("Workspace", "WORKSPACE_NOT_FOUND");
      }
      const { usedBytes, quotaBytes } = quota(ctx.db, ctx.organizationId);
      if (quotaBytes !== null && usedBytes + upload.size > quotaBytes) {
        throw new MockHttpError(413, "STORAGE_QUOTA_EXCEEDED", "Your organization is out of storage. Delete files or upgrade the plan.", { usedBytes, quotaBytes, fileSize: upload.size });
      }
      const mimeType = (upload.type || "application/octet-stream").toLowerCase().slice(0, 200);
      const buf = typeof upload.arrayBuffer === "function" ? await upload.arrayBuffer() : await new Response(upload).arrayBuffer();
      let content: string | null = null;
      if (upload.size <= MAX_INLINE_TEXT && isTextual(mimeType, name)) content = new TextDecoder().decode(buf);
      else if (upload.size <= MAX_INLINE_IMAGE && PREVIEWABLE.has(mimeType)) {
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        content = `data:${mimeType};base64,${btoa(binary)}`;
      }
      const now = nowIso();
      const row: FileRow = {
        id: uid("file"),
        organizationId: ctx.organizationId,
        name,
        mimeType,
        size: upload.size,
        category: category ?? inferCategory(mimeType, name),
        checksum: await sha256(buf),
        workspaceId,
        uploadedById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
        content,
      };
      filesTable(ctx.db).push(row);
      const view = fileView(ctx.db, row);
      logActivity(ctx, { category: "ORGANIZATION", action: "file.uploaded", description: `Uploaded ${row.name}`, target: { type: "file", id: row.id }, metadata: { size: row.size, category: row.category } });
      logAudit(ctx, { module: "Storage", action: "CREATE", entityType: "StoredFile", entityId: row.id, newValue: { ...view, uploadedBy: view.uploadedBy?.email ?? null } });
      return view;
    },
    { permission: "storage:create" },
  );

  r.org.delete(
    "/storage/files/:id",
    (ctx) => {
      const f = requireFile(ctx);
      const rows = filesTable(ctx.db);
      rows.splice(rows.indexOf(f), 1);
      const view = fileView(ctx.db, f);
      logActivity(ctx, { category: "ORGANIZATION", action: "file.deleted", description: `Deleted ${f.name}`, target: { type: "file", id: f.id }, metadata: { size: f.size } });
      logAudit(ctx, { module: "Storage", action: "DELETE", entityType: "StoredFile", entityId: f.id, oldValue: { ...view, uploadedBy: view.uploadedBy?.email ?? null } });
      return { success: true };
    },
    { permission: "storage:delete" },
  );
}

interface SeedFile {
  name: string;
  mimeType: string;
  size: number;
  category: string;
  workspace: string | null;
  by: string;
  daysAgo: number;
}

const mockModule: MockModule = {
  name: "storage",
  seed: (db) => {
    const rand = prng(7);
    const rows = filesTable(db);
    (seedData.files as SeedFile[]).forEach((f, i) => {
      const created = daysAgo(f.daysAgo, rand.int(0, 10));
      let checksum = "";
      for (let k = 0; k < 64; k++) checksum += "0123456789abcdef"[rand.int(0, 15)];
      rows.push({
        id: `file_${String(i + 1).padStart(3, "0")}`,
        organizationId: DEMO_ORG_ID,
        name: f.name,
        mimeType: f.mimeType,
        size: f.size,
        category: f.category as StorageCategory,
        checksum,
        workspaceId: f.workspace,
        uploadedById: f.by,
        createdAt: created,
        updatedAt: created,
        content: null,
      });
    });
  },
  routes,
};

export { mockModule as module };
