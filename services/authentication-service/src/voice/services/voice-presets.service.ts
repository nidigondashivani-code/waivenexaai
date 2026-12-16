import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { RequestContext } from '../../common/context/request-context.js';
import { pageArgs, paginated, ilike } from '../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../foundation/shared/user-summary.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { VoiceChangerPreset } from '../../generated/prisma/client.js';
import type { VoiceListQueryDto } from '../dto/list.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { toUsers } from '../utils/views.js';

const preset = z.strictObject({
  name: z.string().trim().min(1).max(150), description: z.string().max(2000), isDefault: z.boolean(),
  targetVoiceId: z.uuid().nullable(),
  settings: z.strictObject({
    pitch: z.number().min(-12).max(12), speed: z.number().min(0.5).max(2),
    tone: z.enum(['neutral','warm','bright','deep','soft']), emotion: z.string().max(100),
    gender: z.enum(['none','masculine','feminine']), age: z.enum(['none','younger','older']),
    accent: z.string().max(100).nullable(), noiseReduction: z.number().min(0).max(1),
    echoRemoval: z.boolean(), enhancement: z.number().min(0).max(1),
  }),
}).partial();

const missing = () => voiceError(404, 'PRESET_NOT_FOUND', 'Preset not found.');

@Injectable()
export class VoicePresetsService {
  constructor(private readonly db: PrismaService, private readonly audit: AuditService) {}

  private async views(rows: VoiceChangerPreset[]) {
    const ids = [...new Set(rows.flatMap(row => row.createdById ? [row.createdById] : []))];
    const users = toUsers(ids.length ? await this.db.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT }) : []);
    return rows.map(({ organizationId: _, createdById, ...data }) => ({
      ...data, createdBy: createdById ? users.get(createdById) ?? null : null,
    }));
  }

  async list(organizationId: string, q: VoiceListQueryDto) {
    const where = { organizationId, ...(q.search && { name: ilike(q.search) }) };
    const [rows, count] = await Promise.all([
      this.db.voiceChangerPreset.findMany({ where, ...pageArgs(q), orderBy: [{ isDefault: 'desc' }, { name: 'asc' }] }),
      this.db.voiceChangerPreset.count({ where }),
    ]);
    return paginated(await this.views(rows), count, q);
  }

  async save(organizationId: string, raw: unknown, id?: string) {
    const parsed = preset.safeParse(raw);
    if (!parsed.success || (!id && (!parsed.data.settings || !parsed.data.name))) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Invalid preset name or settings.');
    }
    const { isDefault, ...data } = parsed.data;
    const row = await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const table = tx.voiceChangerPreset;
      if (data.targetVoiceId && !await tx.voice.count({ where: { id: data.targetVoiceId, organizationId } })) {
        throw voiceError(400, 'INVALID_VOICE', 'Unknown target voice.');
      }
      const makeDefault = isDefault || !await table.count({ where: { organizationId, isDefault: true } });
      if (makeDefault) await table.updateMany({ where: { organizationId, isDefault: true }, data: { isDefault: false } });
      return id
        ? table.update({ where: { organizationId, id }, data: { ...data, ...(makeDefault && { isDefault: true }) } })
        : table.create({ data: { ...data, organizationId, name: data.name!, settings: data.settings!, isDefault: makeDefault,
            createdById: RequestContext.get()?.userId ?? null } });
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
    const source = await this.db.voiceChangerPreset.findFirst({ where: { organizationId, id } });
    if (!source) throw missing();
    return this.save(organizationId, { name: source.name.slice(0, 143) + ' (copy)', settings: source.settings,
      description: source.description, targetVoiceId: source.targetVoiceId });
  }

  async remove(organizationId: string, id: string) {
    await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const table = tx.voiceChangerPreset;
      const row = await table.findFirst({ where: { organizationId, id } });
      if (!row) throw missing();
      await table.delete({ where: { organizationId, id } });
      if (row.isDefault) {
        const next = await table.findFirst({ where: { organizationId }, orderBy: { name: 'asc' } });
        if (next) await table.update({ where: { organizationId, id: next.id }, data: { isDefault: true } });
      }
    });
    await this.audit.record('DELETE', { organizationId, module: 'voice', entityType: 'VoiceChangerPreset', entityId: id });
    return { success: true };
  }
}
