import { Injectable } from '@nestjs/common';
import { ilike, sortArgs } from '../../common/http/pagination.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { USER_SUMMARY_SELECT } from '../../foundation/shared/user-summary.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateProfileDto, ProfileListQueryDto, UpdateProfileDto } from '../dto/profile.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import type { VoiceProviderKey } from '../interfaces/voice-provider.interface.js';
import { keyFromDb, keyToDb, profileView, readSettings, toUsers, type ProfileRow, type VoiceRow } from '../utils/views.js';
import { VoiceLibraryService } from './voice-library.service.js';

const MODULE = 'voice';
type ProfileWithVoice = ProfileRow & { voice: VoiceRow & { provider: { key: string } } };

const snapshot = (p: ProfileRow) => ({ name: p.name, voiceId: p.voiceId, language: p.language, accent: p.accent, settings: p.settings, pronunciation: p.pronunciation, isDefault: p.isDefault });

/**
 * Voice profiles: a library voice (any provider) with synthesis settings (stability, similarity,
 * style, speaker boost, speed …) and pronunciation rules. Agents speak through a profile.
 */
@Injectable()
export class VoiceProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly library: VoiceLibraryService,
    private readonly audit: AuditService,
  ) {}

  private async views(rows: ProfileWithVoice[]) {
    const ids = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => !!x))];
    const users = toUsers(ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT }) : []);
    const counts = await Promise.all(rows.map((r) => this.prisma.voiceAgent.count({ where: { voiceProfileId: r.id } })));
    return rows.map((r, i) => {
      const { provider, ...voice } = r.voice;
      return profileView(r, voice, keyFromDb(provider.key), { usedByAgents: counts[i]!, createdBy: r.createdById ? (users.get(r.createdById) ?? null) : null });
    });
  }

  private include = { voice: { include: { provider: { select: { key: true } } } } } as const;

  async list(organizationId: string, q: ProfileListQueryDto) {
    const where: Prisma.VoiceProfileWhereInput = { organizationId };
    if (q.search) where.OR = [{ name: ilike(q.search) }, { description: ilike(q.search) }];
    if (q.providerKey) where.voice = { provider: { key: keyToDb(q.providerKey as VoiceProviderKey) } };
    if (q.language) where.language = q.language.includes('-') ? q.language : { startsWith: q.language };
    const [rows, total] = await Promise.all([
      this.prisma.voiceProfile.findMany({
        where,
        include: this.include,
        orderBy: [{ isDefault: 'desc' }, sortArgs(q, ['name', 'createdAt', 'updatedAt'] as const, 'updatedAt')],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.voiceProfile.count({ where }),
    ]);
    return { items: await this.views(rows as ProfileWithVoice[]), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
  }

  private async findRow(organizationId: string, id: string): Promise<ProfileWithVoice> {
    const row = await this.prisma.voiceProfile.findFirst({ where: { id, organizationId }, include: this.include });
    if (!row) throw voiceError(404, 'VOICE_PROFILE_NOT_FOUND', 'Voice profile not found.');
    return row as ProfileWithVoice;
  }

  async get(organizationId: string, id: string) {
    return (await this.views([await this.findRow(organizationId, id)]))[0]!;
  }

  private async nameFree(organizationId: string, name: string, exceptId?: string) {
    const clash = await this.prisma.voiceProfile.findFirst({ where: { organizationId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (clash) throw voiceError(409, 'VOICE_PROFILE_NAME_TAKEN', `A voice profile named "${name}" already exists.`);
  }

  private async clearDefault(organizationId: string, exceptId?: string) {
    await this.prisma.voiceProfile.updateMany({ where: { organizationId, isDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, data: { isDefault: false } });
  }

  async create(organizationId: string, userId: string | null, dto: CreateProfileDto) {
    const name = dto.name.trim();
    await this.nameFree(organizationId, name);
    const voice = await this.library.findRow(organizationId, dto.voiceId);
    const isFirst = (await this.prisma.voiceProfile.count({ where: { organizationId } })) === 0;
    const isDefault = dto.isDefault ?? isFirst;
    if (isDefault) await this.clearDefault(organizationId);
    const row = await this.prisma.voiceProfile.create({
      data: {
        organizationId,
        voiceId: voice.id,
        name,
        description: dto.description?.trim() ?? '',
        language: dto.language,
        accent: dto.accent?.trim() || voice.accent,
        settings: readSettings(dto.settings) as unknown as Prisma.InputJsonValue,
        pronunciation: (dto.pronunciation ?? []) as unknown as Prisma.InputJsonValue,
        isDefault,
        createdById: userId,
      },
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceProfile', entityId: row.id, after: snapshot(row), organizationId });
    return this.get(organizationId, row.id);
  }

  async update(organizationId: string, id: string, dto: UpdateProfileDto) {
    const before = await this.findRow(organizationId, id);
    const data: Prisma.VoiceProfileUncheckedUpdateInput = {};
    if (dto.name !== undefined) {
      await this.nameFree(organizationId, dto.name.trim(), id);
      data.name = dto.name.trim();
    }
    if (dto.description !== undefined) data.description = dto.description.trim();
    if (dto.voiceId !== undefined) data.voiceId = (await this.library.findRow(organizationId, dto.voiceId)).id;
    if (dto.language !== undefined) data.language = dto.language;
    if (dto.accent !== undefined) data.accent = dto.accent.trim();
    if (dto.settings !== undefined) data.settings = readSettings({ ...readSettings(before.settings), ...dto.settings }) as unknown as Prisma.InputJsonValue;
    if (dto.pronunciation !== undefined) data.pronunciation = dto.pronunciation as unknown as Prisma.InputJsonValue;
    if (dto.isDefault === true) {
      await this.clearDefault(organizationId, id);
      data.isDefault = true;
    } else if (dto.isDefault === false) data.isDefault = false;
    const after = await this.prisma.voiceProfile.update({ where: { id }, data });
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProfile', entityId: id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.get(organizationId, id);
  }

  async duplicate(organizationId: string, userId: string | null, id: string) {
    const src = await this.findRow(organizationId, id);
    let name = `${src.name} (copy)`;
    for (let n = 2; await this.prisma.voiceProfile.findFirst({ where: { organizationId, name } }); n++) name = `${src.name} (copy ${n})`;
    const row = await this.prisma.voiceProfile.create({
      data: {
        organizationId,
        voiceId: src.voiceId,
        name: name.slice(0, 80),
        description: src.description,
        language: src.language,
        accent: src.accent,
        settings: src.settings as Prisma.InputJsonValue,
        pronunciation: src.pronunciation as Prisma.InputJsonValue,
        isDefault: false,
        createdById: userId,
      },
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceProfile', entityId: row.id, after: snapshot(row), organizationId });
    return this.get(organizationId, row.id);
  }

  async makeDefault(organizationId: string, id: string) {
    return this.update(organizationId, id, { isDefault: true });
  }

  async remove(organizationId: string, id: string) {
    const row = await this.findRow(organizationId, id);
    const agents = await this.prisma.voiceAgent.count({ where: { voiceProfileId: id } });
    if (agents) throw voiceError(409, 'VOICE_PROFILE_IN_USE', `${agents} voice agent${agents === 1 ? ' uses' : 's use'} this profile. Give ${agents === 1 ? 'it' : 'them'} another voice first.`);
    await this.prisma.voiceProfile.delete({ where: { id } });
    if (row.isDefault) {
      const next = await this.prisma.voiceProfile.findFirst({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.voiceProfile.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    await this.audit.record('DELETE', { module: MODULE, entityType: 'VoiceProfile', entityId: id, before: snapshot(row), organizationId });
    return { success: true };
  }
}
