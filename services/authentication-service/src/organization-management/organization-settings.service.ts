import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateSettingsDto } from './dto/org-management.dto.js';

export const DEFAULT_SETTINGS = {
  dateFormat: 'YYYY-MM-DD',
  timeFormat: '24h',
  weekStartsOn: 1,
  fiscalYearStartMonth: 1,
  allowMemberInvites: true,
  allowedEmailDomains: [] as string[],
};
export type SettingsView = typeof DEFAULT_SETTINGS & { organizationId: string; updatedAt: Date | null };

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[];

@Injectable()
export class OrganizationSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string): Promise<SettingsView> {
    const row = await this.prisma.organizationSettings.findUnique({ where: { organizationId } });
    return row ? this.view(row) : { organizationId, ...DEFAULT_SETTINGS, allowedEmailDomains: [], updatedAt: null };
  }

  async update(organizationId: string, dto: UpdateSettingsDto): Promise<SettingsView> {
    const patch = Object.fromEntries(KEYS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));
    const row = await this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...DEFAULT_SETTINGS, ...patch },
      update: patch,
    });
    return this.view(row);
  }

  private view(row: Record<string, unknown>): SettingsView {
    const out = { organizationId: row.organizationId as string, updatedAt: (row.updatedAt as Date) ?? null } as SettingsView;
    for (const k of KEYS) (out as Record<string, unknown>)[k] = row[k] ?? DEFAULT_SETTINGS[k];
    return out;
  }
}
