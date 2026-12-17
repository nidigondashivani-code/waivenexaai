import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { WorkspaceRole } from '../../generated/prisma/enums.js';
import { ilike } from '../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../foundation/shared/entities/user-summary.js';
import type { ListWorkspacesQueryDto } from '../dto/workspace.dto.js';

export const WORKSPACE_INCLUDE = {
  settings: true,
  _count: { select: { members: true } },
} satisfies Prisma.WorkspaceInclude;

export type WorkspaceRow = Prisma.WorkspaceGetPayload<{ include: typeof WORKSPACE_INCLUDE }>;
export type WorkspaceSettingsPatch = Omit<Prisma.WorkspaceSettingsUncheckedCreateInput, 'workspaceId'>;

/** Data access for workspaces; every query is scoped by organizationId. */
@Injectable()
export class WorkspacesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(organizationId: string, q: ListWorkspacesQueryDto = {}): Promise<WorkspaceRow[]> {
    return this.prisma.workspace.findMany({
      where: {
        organizationId,
        ...(q.status ? { status: q.status } : {}),
        ...(q.search ? { OR: [{ name: ilike(q.search) }, { slug: ilike(q.search) }, { description: ilike(q.search) }] } : {}),
      },
      include: WORKSPACE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
  }

  findById(organizationId: string, id: string): Promise<WorkspaceRow | null> {
    return this.prisma.workspace.findFirst({ where: { id, organizationId }, include: WORKSPACE_INCLUDE });
  }

  slugTaken(organizationId: string, slug: string, exceptId?: string) {
    return this.prisma.workspace.findFirst({ where: { organizationId, slug, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  }

  members(workspaceId: string) {
    return this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  member(workspaceId: string, userId: string) {
    return this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: { user: { select: USER_SUMMARY_SELECT } },
    });
  }

  create(data: { organizationId: string; name: string; slug: string; description: string | null; createdById: string | null }) {
    return this.prisma.workspace.create({ data });
  }

  update(id: string, data: Prisma.WorkspaceUncheckedUpdateInput) {
    return this.prisma.workspace.update({ where: { id }, data });
  }

  /** Members + settings cascade; files are detached. */
  delete(id: string) {
    return this.prisma.workspace.delete({ where: { id } });
  }

  createSettings(data: { workspaceId: string; color: string; icon: string | null }) {
    return this.prisma.workspaceSettings.create({ data });
  }

  upsertSettings(workspaceId: string, patch: WorkspaceSettingsPatch) {
    return this.prisma.workspaceSettings.upsert({
      where: { workspaceId },
      create: { workspaceId, ...patch },
      update: patch,
    });
  }

  addMembers(data: { workspaceId: string; userId: string; role: WorkspaceRole; addedById: string | null }[]) {
    return this.prisma.workspaceMember.createMany({ data });
  }

  updateMemberRole(workspaceId: string, userId: string, role: WorkspaceRole) {
    return this.prisma.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId } },
      data: { role },
      include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    });
  }

  removeMember(workspaceId: string, userId: string) {
    return this.prisma.workspaceMember.delete({ where: { workspaceId_userId: { workspaceId, userId } } });
  }
}
