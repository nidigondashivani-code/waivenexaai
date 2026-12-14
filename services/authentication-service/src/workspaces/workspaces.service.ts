import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { randomSuffix, slugify } from '../common/slug.js';
import { DomainEventsService } from '../common/events/domain-events.service.js';
import { canonicalLanguageTag, canonicalTimeZone } from '../common/locale/reference-data.js';
import { AuditService } from '../foundation/audit/audit.service.js';
import { assertActiveMembers } from '../foundation/shared/members.js';
import { toUserSummary } from '../foundation/shared/user-summary.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { WorkspaceRole } from '../generated/prisma/enums.js';
import type {
  CreateWorkspaceDto,
  ListWorkspacesQueryDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceSettingsDto,
} from './dto/workspace.dto.js';
import { WorkspacesRepository, type WorkspaceRow } from './workspaces.repository.js';

const MODULE = 'workspaces';

export const DEFAULT_WORKSPACE_SETTINGS = {
  timezone: null as string | null,
  defaultLanguage: null as string | null,
  color: '#2563EB',
  icon: null as string | null,
  allowMemberInvites: true,
  preferences: {} as Record<string, unknown>,
};

export function toWorkspaceView(w: WorkspaceRow) {
  return {
    id: w.id,
    organizationId: w.organizationId,
    name: w.name,
    slug: w.slug,
    description: w.description ?? null,
    status: w.status,
    archivedAt: w.archivedAt ?? null,
    memberCount: w._count.members,
    color: w.settings?.color ?? DEFAULT_WORKSPACE_SETTINGS.color,
    icon: w.settings?.icon ?? null,
    createdById: w.createdById ?? null,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}
export type WorkspaceView = ReturnType<typeof toWorkspaceView>;

function settingsView(w: WorkspaceRow) {
  const s = w.settings;
  return {
    workspaceId: w.id,
    timezone: s?.timezone ?? null,
    defaultLanguage: s?.defaultLanguage ?? null,
    color: s?.color ?? DEFAULT_WORKSPACE_SETTINGS.color,
    icon: s?.icon ?? null,
    allowMemberInvites: s?.allowMemberInvites ?? true,
    preferences: (s?.preferences as Record<string, unknown> | undefined) ?? {},
    updatedAt: s?.updatedAt ?? null,
  };
}

/**
 * Workspaces: create, rename, archive / restore, delete, members (with a workspace role) and
 * per-workspace settings that override organization defaults. Every change is audited and
 * published as a `workspace.*` event.
 */
@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: WorkspacesRepository,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListWorkspacesQueryDto = {}) {
    const rows = await this.repo.findAll(organizationId, q);
    return { workspaces: rows.map(toWorkspaceView) };
  }

  async get(organizationId: string, id: string) {
    const w = await this.require(organizationId, id);
    return { ...toWorkspaceView(w), settings: settingsView(w) };
  }

  async create(organizationId: string, userId: string | null, dto: CreateWorkspaceDto): Promise<WorkspaceView> {
    await assertActiveMembers(this.prisma, organizationId, dto.memberIds ?? []);
    const explicit = dto.slug !== undefined;
    let slug = dto.slug ?? slugify(dto.name);
    let created: { id: string } | null = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      if (!(await this.repo.slugTaken(organizationId, slug))) {
        try {
          created = await this.prisma.workspace.create({
            data: { organizationId, name: dto.name, slug, description: dto.description ?? null, createdById: userId },
          });
          break;
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
      if (explicit) break;
      slug = `${slugify(dto.name).slice(0, 40)}-${randomSuffix()}`;
    }
    if (!created) throw slugTaken(slug);
    const workspaceId = created.id;

    if (dto.color || dto.icon) {
      await this.prisma.workspaceSettings.create({
        data: { workspaceId, color: dto.color?.toUpperCase() ?? DEFAULT_WORKSPACE_SETTINGS.color, icon: dto.icon ?? null },
      });
    }
    const members = new Map<string, WorkspaceRole>((dto.memberIds ?? []).map((id) => [id, 'MEMBER']));
    if (userId) members.set(userId, 'ADMIN'); // the creator administers the workspace
    if (members.size) {
      await this.prisma.workspaceMember.createMany({
        data: [...members].map(([uid, role]) => ({ workspaceId, userId: uid, role, addedById: userId })),
      });
    }
    const w = (await this.repo.findById(organizationId, workspaceId))!;
    const view = toWorkspaceView(w);
    await this.audit.created(MODULE, 'Workspace', view, organizationId);
    this.publish('workspace.created', organizationId, view);
    return view;
  }

  async update(organizationId: string, id: string, dto: UpdateWorkspaceDto): Promise<WorkspaceView> {
    const before = toWorkspaceView(await this.require(organizationId, id));
    if (dto.slug && dto.slug !== before.slug && (await this.repo.slugTaken(organizationId, dto.slug, id))) throw slugTaken(dto.slug);
    try {
      await this.prisma.workspace.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw slugTaken(dto.slug ?? before.slug);
      throw err;
    }
    const after = toWorkspaceView((await this.repo.findById(organizationId, id))!);
    await this.audit.updated(MODULE, 'Workspace', before, after, organizationId);
    this.publish('workspace.updated', organizationId, after);
    return after;
  }

  async archive(organizationId: string, id: string): Promise<WorkspaceView> {
    return this.setStatus(organizationId, id, 'ARCHIVED');
  }

  async restore(organizationId: string, id: string): Promise<WorkspaceView> {
    return this.setStatus(organizationId, id, 'ACTIVE');
  }

  async remove(organizationId: string, id: string): Promise<{ success: true }> {
    const before = toWorkspaceView(await this.require(organizationId, id));
    await this.prisma.workspace.delete({ where: { id } }); // members + settings cascade; files are detached
    await this.audit.deleted(MODULE, 'Workspace', before, organizationId);
    this.publish('workspace.deleted', organizationId, before);
    return { success: true };
  }

  // ── Members ──────────────────────────────────────────────────────────────

  async members(organizationId: string, id: string) {
    await this.require(organizationId, id);
    const rows = await this.repo.members(id);
    return { members: rows.map(memberView) };
  }

  async addMembers(organizationId: string, id: string, actorId: string | null, userIds: string[], role: WorkspaceRole = 'MEMBER') {
    const w = await this.require(organizationId, id);
    await assertActiveMembers(this.prisma, organizationId, userIds);
    const existing = new Set((await this.repo.members(id)).map((m) => m.userId));
    const added = userIds.filter((u) => !existing.has(u));
    if (added.length) {
      await this.prisma.workspaceMember.createMany({ data: added.map((userId) => ({ workspaceId: id, userId, role, addedById: actorId })) });
    }
    const rows = await this.repo.members(id);
    for (const m of rows.filter((r) => added.includes(r.userId))) {
      await this.audit.created(MODULE, 'WorkspaceMember', { id: `${id}:${m.userId}`, workspaceId: id, userId: m.userId, role: m.role }, organizationId);
      this.events.publish('workspace.member_added', organizationId, { workspaceId: id, workspace: w.name, userId: m.userId, email: m.user.email, role: m.role }, {
        target: { type: 'workspace', id },
      });
    }
    return { members: rows.map(memberView), added: added.length };
  }

  async updateMember(organizationId: string, id: string, userId: string, role: WorkspaceRole) {
    const w = await this.require(organizationId, id);
    const before = await this.requireMember(id, userId);
    const after = await this.prisma.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId: id, userId } },
      data: { role },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
    const key = `${id}:${userId}`;
    await this.audit.updated(MODULE, 'WorkspaceMember', { id: key, role: before.role }, { id: key, role: after.role }, organizationId);
    this.events.publish('workspace.updated', organizationId, { id, name: w.name, section: 'members', userId, email: after.user.email, role }, {
      target: { type: 'workspace', id },
    });
    return memberView(after);
  }

  async removeMember(organizationId: string, id: string, userId: string) {
    const w = await this.require(organizationId, id);
    const before = await this.requireMember(id, userId);
    await this.prisma.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId: id, userId } } });
    await this.audit.deleted(MODULE, 'WorkspaceMember', { id: `${id}:${userId}`, workspaceId: id, userId, role: before.role }, organizationId);
    this.events.publish('workspace.member_removed', organizationId, { workspaceId: id, workspace: w.name, userId, email: before.user.email }, {
      target: { type: 'workspace', id },
    });
    return { success: true as const };
  }

  // ── Settings ─────────────────────────────────────────────────────────────

  async getSettings(organizationId: string, id: string) {
    return settingsView(await this.require(organizationId, id));
  }

  async updateSettings(organizationId: string, id: string, dto: UpdateWorkspaceSettingsDto) {
    const w = await this.require(organizationId, id);
    const before = settingsView(w);
    const preferences = { ...before.preferences };
    for (const [k, v] of Object.entries(dto.preferences ?? {})) {
      if (v === null) delete preferences[k];
      else preferences[k] = v;
    }
    if (Object.keys(preferences).length > 50) {
      throw new ConflictException({ message: 'A workspace can store at most 50 preferences', code: 'TOO_MANY_PREFERENCES' });
    }
    const patch = {
      ...(dto.timezone !== undefined ? { timezone: dto.timezone === null ? null : canonicalTimeZone(dto.timezone) } : {}),
      ...(dto.defaultLanguage !== undefined ? { defaultLanguage: dto.defaultLanguage === null ? null : canonicalLanguageTag(dto.defaultLanguage) } : {}),
      ...(dto.color !== undefined ? { color: dto.color.toUpperCase() } : {}),
      ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
      ...(dto.allowMemberInvites !== undefined ? { allowMemberInvites: dto.allowMemberInvites } : {}),
      ...(dto.preferences !== undefined ? { preferences: preferences as Prisma.InputJsonValue } : {}),
    };
    await this.prisma.workspaceSettings.upsert({
      where: { workspaceId: id },
      create: { workspaceId: id, ...patch },
      update: patch,
    });
    const after = settingsView((await this.repo.findById(organizationId, id))!);
    await this.audit.updated(MODULE, 'WorkspaceSettings', { id, ...before }, { id, ...after }, organizationId);
    this.events.publish('workspace.updated', organizationId, { id, name: w.name, section: 'settings' }, { target: { type: 'workspace', id } });
    return after;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  private async setStatus(organizationId: string, id: string, status: 'ACTIVE' | 'ARCHIVED'): Promise<WorkspaceView> {
    const row = await this.require(organizationId, id);
    const before = toWorkspaceView(row);
    if (row.status === status) return before;
    await this.prisma.workspace.update({ where: { id }, data: { status, archivedAt: status === 'ARCHIVED' ? new Date() : null } });
    const after = toWorkspaceView((await this.repo.findById(organizationId, id))!);
    await this.audit.updated(MODULE, 'Workspace', before, after, organizationId);
    this.publish(status === 'ARCHIVED' ? 'workspace.archived' : 'workspace.restored', organizationId, after);
    return after;
  }

  private async require(organizationId: string, id: string): Promise<WorkspaceRow> {
    const w = await this.repo.findById(organizationId, id);
    if (!w) throw new NotFoundException({ message: 'Workspace not found', code: 'WORKSPACE_NOT_FOUND' });
    return w;
  }

  private async requireMember(workspaceId: string, userId: string) {
    const m = await this.repo.member(workspaceId, userId);
    if (!m) throw new NotFoundException({ message: 'This person is not in the workspace', code: 'WORKSPACE_MEMBER_NOT_FOUND' });
    return m;
  }

  private publish(type: string, organizationId: string, w: WorkspaceView) {
    this.events.publish(type, organizationId, { id: w.id, name: w.name, slug: w.slug }, { target: { type: 'workspace', id: w.id } });
  }
}

function memberView(m: { userId: string; role: WorkspaceRole; createdAt: Date; addedById: string | null; user: { id: string; name: string; email: string; avatarUrl: string | null } }) {
  return { user: toUserSummary(m.user)!, role: m.role, addedById: m.addedById ?? null, addedAt: m.createdAt };
}

function slugTaken(slug: string) {
  return new ConflictException({
    message: 'A workspace with this slug already exists in the organization',
    code: 'SLUG_TAKEN',
    details: { slug, field: 'slug' },
  });
}
