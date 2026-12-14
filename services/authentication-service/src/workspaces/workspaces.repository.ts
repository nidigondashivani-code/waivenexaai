import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ilike } from '../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../foundation/shared/user-summary.js';
import type { ListWorkspacesQueryDto } from './dto/workspace.dto.js';

export const WORKSPACE_INCLUDE = {
  settings: true,
  _count: { select: { members: true } },
} satisfies Prisma.WorkspaceInclude;

export type WorkspaceRow = Prisma.WorkspaceGetPayload<{ include: typeof WORKSPACE_INCLUDE }>;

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
}
