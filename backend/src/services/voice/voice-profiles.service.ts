import { AuditService } from '#app/services/audit/audit.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { CreateProfileDto, ProfileListQueryDto, UpdateProfileDto } from '#app/dto/voice/profile.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceProfilesRepository, type ProfileWithVoice } from '#app/repositories/voice/voice-profiles.repository.js';
import { keyFromDb, profileView, readSettings, toUsers, type ProfileRow } from '#app/helpers/voice/views.js';
import { assertCanManage, assertEverySector, canManage, currentSector, sectorFor } from '#app/utils/sector-scope.js';
import { VoiceLibraryService } from './voice-library.service.js';

const MODULE = 'voice';

const snapshot = (p: ProfileRow) => ({ name: p.name, voiceId: p.voiceId, language: p.language, accent: p.accent, settings: p.settings, pronunciation: p.pronunciation, isDefault: p.isDefault, departmentId: p.departmentId });

/**
 * Voice profiles: a library voice (any provider) with synthesis settings (stability, similarity,
 * style, speaker boost, speed …) and pronunciation rules. Agents speak through a profile. A profile
 * belongs to a sector; the ones without a department are shared with the whole organization.
 */
export class VoiceProfilesService {
  constructor(
    private readonly profiles: VoiceProfilesRepository,
    private readonly library: VoiceLibraryService,
    private readonly audit: AuditService,
  ) {}

  private async views(rows: ProfileWithVoice[]) {
    const ids = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => !!x))];
    const users = toUsers(ids.length ? await this.profiles.userSummaries(ids) : []);
    const counts = await Promise.all(rows.map((r) => this.profiles.countAgentsUsing(r.id)));
    return rows.map((r, i) => {
      const { provider, ...voice } = r.voice;
      return profileView(r, voice, keyFromDb(provider.key), { usedByAgents: counts[i]!, createdBy: r.createdById ? (users.get(r.createdById) ?? null) : null, department: r.department, canEdit: canManage(r) });
    });
  }

  async list(organizationId: string, q: ProfileListQueryDto) {
    const [rows, total] = await this.profiles.findPage(organizationId, q);
    return { items: await this.views(rows), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
  }

  private async findRow(organizationId: string, id: string): Promise<ProfileWithVoice> {
    const row = await this.profiles.findWithVoice(organizationId, id);
    if (!row) throw voiceError(404, 'VOICE_PROFILE_NOT_FOUND', 'Voice profile not found.');
    return row;
  }

  async get(organizationId: string, id: string) {
    return (await this.views([await this.findRow(organizationId, id)]))[0]!;
  }

  /** The profile an agent speaks with: whoever can see the agent can see its voice. */
  async ofAgent(organizationId: string, id: string) {
    const row = await this.profiles.findWithVoice(organizationId, id, true);
    if (!row) throw voiceError(404, 'VOICE_PROFILE_NOT_FOUND', 'Voice profile not found.');
    return (await this.views([row]))[0]!;
  }

  private async nameFree(organizationId: string, name: string, exceptId?: string) {
    const clash = await this.profiles.findNameClash(organizationId, name, exceptId);
    if (clash) throw voiceError(409, 'VOICE_PROFILE_NAME_TAKEN', `A voice profile named "${name}" already exists.`);
  }

  private async clearDefault(organizationId: string, exceptId?: string) {
    await this.profiles.clearDefault(organizationId, exceptId);
  }

  async create(organizationId: string, userId: string | null, dto: CreateProfileDto) {
    const name = dto.name.trim();
    const departmentId = sectorFor(dto.departmentId);
    if (dto.isDefault) assertEverySector('choose the default voice');
    await this.nameFree(organizationId, name);
    const voice = await this.library.findRow(organizationId, dto.voiceId);
    const isFirst = (await this.profiles.count(organizationId)) === 0;
    const isDefault = dto.isDefault ?? isFirst;
    if (isDefault) await this.clearDefault(organizationId);
    const row = await this.profiles.create({
        organizationId,
        voiceId: voice.id,
        name,
        description: dto.description?.trim() ?? '',
        language: dto.language,
        accent: dto.accent?.trim() || voice.accent,
        settings: readSettings(dto.settings) as unknown as Prisma.InputJsonValue,
        pronunciation: (dto.pronunciation ?? []) as unknown as Prisma.InputJsonValue,
        isDefault,
        departmentId,
        createdById: userId,
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceProfile', entityId: row.id, after: snapshot(row), organizationId });
    return this.get(organizationId, row.id);
  }

  async update(organizationId: string, id: string, dto: UpdateProfileDto) {
    const before = await this.findRow(organizationId, id);
    if (dto.isDefault !== undefined) assertEverySector('choose the default voice');
    if (Object.keys(dto).some((k) => k !== 'isDefault')) assertCanManage(before, 'voice profile');
    const data: Prisma.VoiceProfileUncheckedUpdateInput = {};
    if (dto.departmentId !== undefined && dto.departmentId !== before.departmentId) data.departmentId = sectorFor(dto.departmentId);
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
    const after = await this.profiles.update(id, data);
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceProfile', entityId: id, before: snapshot(before), after: snapshot(after), organizationId });
    return this.get(organizationId, id);
  }

  async duplicate(organizationId: string, userId: string | null, id: string) {
    const src = await this.findRow(organizationId, id);
    let name = `${src.name} (copy)`;
    for (let n = 2; await this.profiles.findByName(organizationId, name); n++) name = `${src.name} (copy ${n})`;
    const row = await this.profiles.create({
        organizationId,
        voiceId: src.voiceId,
        name: name.slice(0, 80),
        description: src.description,
        language: src.language,
        accent: src.accent,
        settings: src.settings as Prisma.InputJsonValue,
        pronunciation: src.pronunciation as Prisma.InputJsonValue,
        isDefault: false,
        departmentId: currentSector().all ? src.departmentId : sectorFor(canManage(src) ? src.departmentId : null),
        createdById: userId,
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceProfile', entityId: row.id, after: snapshot(row), organizationId });
    return this.get(organizationId, row.id);
  }

  async makeDefault(organizationId: string, id: string) {
    return this.update(organizationId, id, { isDefault: true });
  }

  async remove(organizationId: string, id: string) {
    const row = await this.findRow(organizationId, id);
    assertCanManage(row, 'voice profile');
    const agents = await this.profiles.countAgentsUsing(id);
    if (agents) throw voiceError(409, 'VOICE_PROFILE_IN_USE', `${agents} voice agent${agents === 1 ? ' uses' : 's use'} this profile. Give ${agents === 1 ? 'it' : 'them'} another voice first.`);
    await this.profiles.delete(id);
    if (row.isDefault) {
      const next = await this.profiles.oldest(organizationId);
      if (next) await this.profiles.update(next.id, { isDefault: true });
    }
    await this.audit.record('DELETE', { module: MODULE, entityType: 'VoiceProfile', entityId: id, before: snapshot(row), organizationId });
    return { success: true };
  }
}
