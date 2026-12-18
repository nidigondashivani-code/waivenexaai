import { planLimits } from '#modules/foundation/billing/models/constants/plans.js';

/** Pure storage rules (no Nest / Prisma): categories, file names, quotas. */

export const STORAGE_CATEGORIES = ['DOCUMENT', 'IMAGE', 'VOICE', 'VIDEO', 'KNOWLEDGE', 'EXPORT', 'OTHER'] as const;
export type StorageCategoryName = (typeof STORAGE_CATEGORIES)[number];

const GB = 1024 ** 3;

/**
 * Storage quota of an organization — the single place it is decided. The plan's `storageGb`
 * (billing/plans.ts) when the organization has a subscription; otherwise the Free plan's allowance.
 * `null` means unlimited.
 */
export function storageQuotaBytes(planKey: string | null | undefined): number | null {
  const gb = planLimits(planKey ?? 'free').storageGb;
  return gb === null ? null : gb * GB;
}

const DOCUMENT_MIME = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.oasis.opendocument',
  'application/rtf',
  'text/plain',
  'text/markdown',
  'text/html',
];
const EXPORT_MIME = ['text/csv', 'application/zip', 'application/x-zip-compressed', 'application/gzip', 'application/json', 'application/x-ndjson'];

/** Category from the MIME type (and extension as a fallback for generic MIME types). */
export function inferCategory(mimeType: string, fileName: string): StorageCategoryName {
  const mime = mimeType.toLowerCase();
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  if (mime.startsWith('image/')) return 'IMAGE';
  if (mime.startsWith('audio/')) return 'VOICE';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (EXPORT_MIME.includes(mime) || ['csv', 'zip', 'gz', 'json', 'ndjson'].includes(ext)) return 'EXPORT';
  if (DOCUMENT_MIME.some((m) => mime.startsWith(m)) || ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'txt', 'md', 'rtf'].includes(ext)) {
    return 'DOCUMENT';
  }
  return 'OTHER';
}

/** Executables and scripts are never stored: they would be served back to other members. */
const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'dll', 'sys', 'ps1', 'psm1', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh',
  'hta', 'jar', 'sh', 'bash', 'app', 'dmg', 'pkg', 'deb', 'rpm', 'apk', 'lnk', 'reg',
]);

export function isBlockedFile(fileName: string): boolean {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  return fileName.includes('.') && BLOCKED_EXTENSIONS.has(ext);
}

/** Images a browser renders safely inline (SVG excluded: it can carry scripts). */
export const PREVIEWABLE_MIME = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

/**
 * Display name from the uploaded file name: strips path components, control characters and
 * characters that are unsafe in file systems / headers; caps the length keeping the extension.
 */
export function sanitizeFileName(raw: string): string {
  let name = (raw ?? '').split(/[\\/]/).pop() ?? '';
  name = name
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex -- control characters are exactly what must be stripped
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  if (name.length > 200) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : '';
    name = name.slice(0, 200 - ext.length) + ext;
  }
  return name || 'file';
}

/** `Content-Disposition` with an RFC 5987 UTF-8 name and an ASCII fallback. */
export function contentDisposition(type: 'attachment' | 'inline', fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename*=UTF-8''${encoded}; filename="${ascii}"`;
}
