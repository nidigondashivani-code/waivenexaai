import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AI_LIMITS, AI_MODELS, AI_SETTING_KEYS, AI_TONES, DEFAULT_AI_SETTINGS, type AiSettingsFields } from './ai-defaults.js';
import type { UpdateAiSettingsDto } from './dto/ai-settings.dto.js';

const MODULE = 'settings';

export type AiSettingsView = AiSettingsFields & { organizationId: string; updatedAt: Date | null };

/**
 * Organization AI defaults (stored on OrganizationSettings). General, localization and branding
 * settings are served by the organization-management module; this service owns the AI section.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  options() {
    return { models: AI_MODELS, tones: AI_TONES, limits: AI_LIMITS, defaults: DEFAULT_AI_SETTINGS };
  }

  async getAi(organizationId: string): Promise<AiSettingsView> {
    const row = await this.prisma.organizationSettings.findUnique({ where: { organizationId } });
    return view(organizationId, row as Record<string, unknown> | null);
  }

  async updateAi(organizationId: string, dto: UpdateAiSettingsDto): Promise<AiSettingsView> {
    const patch = Object.fromEntries(AI_SETTING_KEYS.filter((k) => dto[k] !== undefined).map((k) => [k, dto[k]]));
    return this.write(organizationId, patch, 'AI defaults');
  }

  /** Restores every AI default. */
  resetAi(organizationId: string): Promise<AiSettingsView> {
    return this.write(organizationId, { ...DEFAULT_AI_SETTINGS }, 'AI defaults (reset)');
  }

  private async write(organizationId: string, patch: Record<string, unknown>, section: string): Promise<AiSettingsView> {
    const before = await this.getAi(organizationId);
    const row = await this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...patch },
      update: patch,
    });
    const after = view(organizationId, row as unknown as Record<string, unknown>);
    await this.audit.updated(MODULE, 'OrganizationSettings', auditable(before), auditable(after), organizationId);
    this.events.publish('settings.updated', organizationId, { section }, { target: { type: 'organization_settings', id: organizationId } });
    return after;
  }
}

function view(organizationId: string, row: Record<string, unknown> | null): AiSettingsView {
  const out = { organizationId, updatedAt: (row?.updatedAt as Date | undefined) ?? null } as AiSettingsView;
  for (const k of AI_SETTING_KEYS) (out as Record<string, unknown>)[k] = row?.[k] ?? DEFAULT_AI_SETTINGS[k];
  return out;
}

const auditable = (v: AiSettingsView) => {
  const { organizationId, updatedAt: _u, ...rest } = v;
  return { id: organizationId, ...rest };
};
