import { OrganizationSettingsRepository } from '#app/repositories/organization-management/organization-settings.repository.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';
import { omitTimestamps } from '#app/utils/organization-management/audit-projections.js';
import type { UpdateSettingsDto } from '#app/dto/organization-management/org-management.dto.js';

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

export class OrganizationSettingsService {
  constructor(
    private readonly settings: OrganizationSettingsRepository,
    private readonly changes: OrganizationChangeRecorder,
  ) {}

  async get(organizationId: string): Promise<SettingsView> {
    const row = await this.settings.find(organizationId);
    return row ? this.view(row) : { organizationId, ...DEFAULT_SETTINGS, allowedEmailDomains: [], updatedAt: null };
  }

  async update(organizationId: string, dto: UpdateSettingsDto): Promise<SettingsView> {
    const before = await this.get(organizationId);
    const patch = Object.fromEntries(KEYS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));
    const row = await this.settings.upsert(organizationId, { ...DEFAULT_SETTINGS, ...patch }, patch);
    const after = this.view(row);
    await this.changes.updated(organizationId, 'settings', 'OrganizationSettings', omitTimestamps(before), omitTimestamps(after));
    return after;
  }

  private view(row: Record<string, unknown>): SettingsView {
    const out = { organizationId: row.organizationId as string, updatedAt: (row.updatedAt as Date) ?? null } as SettingsView;
    for (const k of KEYS) (out as Record<string, unknown>)[k] = row[k] ?? DEFAULT_SETTINGS[k];
    return out;
  }
}
