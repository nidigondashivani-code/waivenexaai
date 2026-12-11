import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { isUniqueViolation } from '../prisma/prisma-errors.js';
import { randomSuffix, slugify } from '../common/slug.js';
import type { Workspace } from '../generated/prisma/client.js';
import type { CreateWorkspaceDto } from './dto/workspace.dto.js';

const view = (w: Workspace) => ({
  id: w.id,
  organizationId: w.organizationId,
  name: w.name,
  slug: w.slug,
  createdById: w.createdById ?? null,
  createdAt: w.createdAt,
});

@Injectable()
export class WorkspacesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(organizationId: string, userId: string, dto: CreateWorkspaceDto) {
    const explicit = dto.slug !== undefined;
    let slug = dto.slug ?? slugify(dto.name);
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await this.prisma.workspace.findUnique({
        where: { organizationId_slug: { organizationId, slug } },
      });
      if (!taken) {
        try {
          const ws = await this.prisma.workspace.create({
            data: { organizationId, name: dto.name, slug, createdById: userId },
          });
          return view(ws);
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
      if (explicit) break;
      slug = `${slugify(dto.name).slice(0, 40)}-${randomSuffix()}`;
    }
    throw new ConflictException({
      message: 'A workspace with this slug already exists in the organization',
      code: 'SLUG_TAKEN',
      details: { slug },
    });
  }

  async list(organizationId: string) {
    const workspaces = await this.prisma.workspace.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });
    return { workspaces: workspaces.map(view) };
  }
}
