import { z } from 'zod';
import { RequestContext } from '#app/utils/request-context.js';
import { paginated } from '#app/dto/common/pagination.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { UnitOfWork } from '#app/prisma/unit-of-work.js';
import type { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoicePresetsRepository, type PresetRow } from '#app/repositories/voice/voice-presets.repository.js';
import { assertCanManage, assertEverySector } from '#app/utils/sector-scope.js';
import { toUsers } from '#app/helpers/voice/views.js';

const preset = z.strictObject({
  name: z.string().trim().min(1).max(150), description: z.string().max(2000), isDefault: z.boolean(),
  targetVoiceId: z.uuid().nullable(),
  settings: z.strictObject({
    pitch: z.number().min(-12).max(12), speed: z.number().min(0.5).max(2),
    tone: z.enum(['neutral','warm','bright','deep','soft']), emotion: z.string().max(100),
    gender: z.enum(['none','masculine','feminine']), age: z.enum(['none','younger','older']),
    accent: z.string().max(100).nullable(), noiseReduction: z.number().min(0).max(1),
    echoRemoval: z.boolean(), enhancement: z.number().min(0).max(1),
    stability: z.number().min(0).max(1).optional(),
    similarity: z.number().min(0).max(1).optional(),
    energy: z.number().min(0).max(1).optional(),
    clarity: z.number().min(0).max(1).optional(),
    accentStrength: z.number().min(0).max(1).optional(),
    voiceStyle: z.enum(['conversational', 'narration', 'support', 'sales', 'formal']).optional(),
  }),
}).partial();

const missing = () => voiceError(404, 'PRESET_NOT_FOUND', 'Preset not found.');

export class VoicePresetsService {
  constructor(private readonly repo: VoicePresetsRepository, private readonly uow: UnitOfWork, private readonly audit: AuditService) {}

  private async views(rows: PresetRow[]) {
    const ids = [...new Set(rows.flatMap(row => row.createdById ? [row.createdById] : []))];
    const users = toUsers(ids.length ? await this.repo.users(ids) : []);
    return rows.map(({ organizationId: _, createdById, ...data }) => ({
      ...data, createdBy: createdById ? users.get(createdById) ?? null : null,
    }));
  }

  async list(organizationId: string, q: VoiceListQueryDto) {
    const [rows, count] = await this.repo.page(organizationId, q);
    return paginated(await this.views(rows), count, q);
  }

  async save(organizationId: string, raw: unknown, id?: string) {
    const parsed = preset.safeParse(raw);
    if (!parsed.success || (!id && (!parsed.data.settings || !parsed.data.name))) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Invalid preset name or settings.');
    }
    const { isDefault, ...data } = parsed.data;
    if (isDefault) assertEverySector('choose the default preset');
    const row = await this.uow.run(async tx => {
      await this.repo.lockOrganization(organizationId, tx);
      const current = id ? await this.repo.find(organizationId, id, tx) : null;
      if (current) assertCanManage({ departmentId: null, createdById: current.createdById }, 'preset');
      if (data.targetVoiceId && !await this.repo.countVoice(organizationId, data.targetVoiceId, tx)) {
        throw voiceError(400, 'INVALID_VOICE', 'Unknown target voice.');
      }
      const makeDefault = isDefault || !await this.repo.countDefaults(organizationId, tx);
      if (makeDefault) await this.repo.clearDefault(organizationId, tx);
      return id
        ? this.repo.update(organizationId, id, { ...data, ...(makeDefault && { isDefault: true }) }, tx)
        : this.repo.create({ ...data, organizationId, name: data.name!, settings: data.settings!, isDefault: makeDefault,
            createdById: RequestContext.get()?.userId ?? null }, tx);
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error) {
        if (error.code === 'P2002') throw voiceError(409, 'PRESET_EXISTS', 'Preset name already in use.');
        if (error.code === 'P2025') throw missing();
      }
      throw error;
    });
    await this.audit.record(id ? 'UPDATE' : 'CREATE', { organizationId, module: 'voice', entityType: 'VoiceChangerPreset', entityId: row.id });
    return (await this.views([row]))[0]!;
  }

  async duplicate(organizationId: string, id: string) {
    const source = await this.repo.find(organizationId, id);
    if (!source) throw missing();
    return this.save(organizationId, { name: source.name.slice(0, 143) + ' (copy)', settings: source.settings,
      description: source.description, targetVoiceId: source.targetVoiceId });
  }

  async remove(organizationId: string, id: string) {
    await this.uow.run(async tx => {
      await this.repo.lockOrganization(organizationId, tx);
      const row = await this.repo.find(organizationId, id, tx);
      if (!row) throw missing();
      assertCanManage({ departmentId: null, createdById: row.createdById }, 'preset');
      await this.repo.delete(organizationId, id, tx);
      if (row.isDefault) {
        const next = await this.repo.firstByName(organizationId, tx);
        if (next) await this.repo.update(organizationId, next.id, { isDefault: true }, tx);
      }
    });
    await this.audit.record('DELETE', { organizationId, module: 'voice', entityType: 'VoiceChangerPreset', entityId: id });
    return { success: true };
  }

  async exportPreset(organizationId: string, id: string) {
    const row = await this.repo.find(organizationId, id);
    if (!row) throw missing();
    await this.audit.record('CREATE', { organizationId, module: 'voice_customization', entityType: 'VoiceChangerPreset', entityId: row.id, after: { activityAction: 'EXPORT', name: row.name } });
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      preset: {
        name: row.name,
        description: row.description,
        settings: row.settings,
      },
    };
  }

  async importPreset(organizationId: string, raw: unknown) {
    const importSchema = z.object({
      preset: z.object({
        name: z.string().trim().min(1).max(150),
        description: z.string().max(2000).optional(),
        settings: preset.shape.settings.unwrap(),
      }),
    });
    const body = importSchema.safeParse(raw);
    if (!body.success) {
      throw voiceError(400, 'INVALID_IMPORT_FILE', 'Invalid preset JSON file. Please export a valid GAVOX preset.');
    }
    const baseName = body.data.preset.name.slice(0, 130);
    const created = await this.save(organizationId, {
      name: `${baseName} (Imported)`,
      description: body.data.preset.description ?? '',
      settings: body.data.preset.settings,
    }).catch(async () =>
      this.save(organizationId, {
        name: `${baseName} (${Date.now().toString().slice(-4)})`,
        description: body.data.preset.description ?? '',
        settings: body.data.preset.settings,
      }),
    );
    await this.audit.record('CREATE', { organizationId, module: 'voice_customization', entityType: 'VoiceChangerPreset', entityId: created.id, after: { activityAction: 'IMPORT', name: created.name } });
    return created;
  }
}
