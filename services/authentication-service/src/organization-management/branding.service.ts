import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateBrandingDto } from './dto/org-management.dto.js';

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

@Injectable()
export class BrandingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns stored branding, or defaults when the organization never customised it. */
  async get(organizationId: string): Promise<BrandingView> {
    const row = await this.prisma.organizationBranding.findUnique({ where: { organizationId } });
    return row ? this.view(row) : { organizationId, ...DEFAULT_BRANDING, updatedAt: null };
  }

  async update(organizationId: string, dto: UpdateBrandingDto): Promise<BrandingView> {
    const patch = Object.fromEntries(KEYS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));
    const row = await this.prisma.organizationBranding.upsert({
      where: { organizationId },
      create: { organizationId, ...DEFAULT_BRANDING, ...patch },
      update: patch,
    });
    return this.view(row);
  }

  private view(row: Record<string, unknown>): BrandingView {
    const out = { organizationId: row.organizationId as string, updatedAt: (row.updatedAt as Date) ?? null } as BrandingView;
    for (const k of KEYS) (out as Record<string, unknown>)[k] = row[k] ?? DEFAULT_BRANDING[k];
    return out;
  }
}
