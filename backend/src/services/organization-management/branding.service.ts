import { BadRequestException } from '#app/utils/http-exceptions.js';
import { BrandingRepository } from '#app/repositories/organization-management/branding.repository.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';
import { brandingAudit } from '#app/utils/organization-management/audit-projections.js';
import type { BrandingAsset, UpdateBrandingDto } from '#app/dto/organization-management/org-management.dto.js';

export const DEFAULT_BRANDING = {
  logoUrl: null as string | null,
  logoDarkUrl: null as string | null,
  faviconUrl: null as string | null,
  primaryColor: '#4F46E5',
  secondaryColor: '#0EA5E9',
  accentColor: '#F59E0B',
  fontFamily: null as string | null,
  emailFooter: null as string | null,
};
export type BrandingView = typeof DEFAULT_BRANDING & { organizationId: string; updatedAt: Date | null };

const KEYS = Object.keys(DEFAULT_BRANDING) as (keyof typeof DEFAULT_BRANDING)[];

export class BrandingService {
  constructor(
    private readonly branding: BrandingRepository,
    private readonly changes: OrganizationChangeRecorder,
  ) {}

  /** Returns stored branding, or defaults when the organization never customised it. */
  async get(organizationId: string): Promise<BrandingView> {
    const row = await this.branding.find(organizationId);
    return row ? this.view(row) : { organizationId, ...DEFAULT_BRANDING, updatedAt: null };
  }

  async update(organizationId: string, dto: UpdateBrandingDto): Promise<BrandingView> {
    const before = await this.get(organizationId);
    const patch = Object.fromEntries(KEYS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));
    const row = await this.branding.upsert(organizationId, { ...DEFAULT_BRANDING, ...patch }, patch);
    return this.recorded(organizationId, before, this.view(row));
  }

  /**
   * Stores an uploaded logo / dark logo / favicon inline as a data URL (images are small, and the
   * branding row is the single source the dashboard, emails and invitation pages read). Pass null to clear.
   */
  async setAsset(organizationId: string, variant: BrandingAsset, file: { buffer: Buffer; mimetype?: string } | null): Promise<BrandingView> {
    const before = await this.get(organizationId);
    const key = ASSET_FIELDS[variant];
    const value = file ? toImageDataUrl(file.buffer) : null;
    const row = await this.branding.upsert(organizationId, { ...DEFAULT_BRANDING, [key]: value }, { [key]: value });
    return this.recorded(organizationId, before, this.view(row));
  }

  private async recorded(organizationId: string, before: BrandingView, after: BrandingView): Promise<BrandingView> {
    await this.changes.updated(organizationId, 'branding', 'OrganizationBranding', brandingAudit(before), brandingAudit(after));
    return after;
  }

  private view(row: Record<string, unknown>): BrandingView {
    const out = { organizationId: row.organizationId as string, updatedAt: (row.updatedAt as Date) ?? null } as BrandingView;
    for (const k of KEYS) (out as Record<string, unknown>)[k] = row[k] ?? DEFAULT_BRANDING[k];
    return out;
  }
}

export const MAX_BRANDING_ASSET_BYTES = 512 * 1024;
const ASSET_FIELDS = { logo: 'logoUrl', logoDark: 'logoDarkUrl', favicon: 'faviconUrl' } as const;

/** Sniffs the real image type from its bytes (the client-sent mime type is not trusted). */
export function sniffImageType(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'image/gif';
  if (buf.length >= 4 && buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'image/x-icon';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 1024)).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return null;
}

function toImageDataUrl(buf: Buffer): string {
  if (buf.length === 0) throw new BadRequestException({ message: 'The file is empty', code: 'FILE_EMPTY' });
  if (buf.length > MAX_BRANDING_ASSET_BYTES) {
    throw new BadRequestException({ message: 'Images must be 512 KB or smaller', code: 'FILE_TOO_LARGE' });
  }
  const type = sniffImageType(buf);
  if (!type) throw new BadRequestException({ message: 'Upload a PNG, JPEG, WebP, GIF, SVG or ICO image', code: 'UNSUPPORTED_FILE_TYPE' });
  if (type === 'image/svg+xml') {
    const text = buf.toString('utf8').toLowerCase();
    // Scripted SVGs are refused outright, even though <img> would not run them.
    if (/<script|javascript:|\son[a-z]+\s*=|<foreignobject/.test(text)) {
      throw new BadRequestException({ message: 'SVG images may not contain scripts or event handlers', code: 'UNSAFE_SVG' });
    }
  }
  return `data:${type};base64,${buf.toString('base64')}`;
}
