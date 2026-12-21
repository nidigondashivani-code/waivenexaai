import { PrismaService } from '#app/prisma/prisma.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import { LEAD_SORT, TASK_SORT, type ListLeadsQueryDto, type ListTasksQueryDto } from '#app/dto/leads/lead.dto.js';

const LEAD_INCLUDE = {
  assignedEmployee: { select: USER_SUMMARY_SELECT },
  _count: { select: { tasks: true } },
} satisfies Prisma.LeadInclude;
export type LeadRow = Prisma.LeadGetPayload<{ include: typeof LEAD_INCLUDE }>;

const TASK_INCLUDE = {
  assignedEmployee: { select: USER_SUMMARY_SELECT },
  lead: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude;
export type TaskRow = Prisma.TaskGetPayload<{ include: typeof TASK_INCLUDE }>;

/**
 * Who may see which rows: `userId` set means "only what is assigned to or was created by this person"
 * (employees); null means the whole organization (owners and whoever may assign work).
 */
export interface WorkScope {
  onlyUserId: string | null;
}

const own = (scope: WorkScope) => (scope.onlyUserId ? { OR: [{ assignedEmployeeId: scope.onlyUserId }, { createdById: scope.onlyUserId }] } : {});
const assignee = (assignedTo: string | undefined, me: string | null) =>
  assignedTo === undefined ? {} : { assignedEmployeeId: assignedTo === 'unassigned' ? null : assignedTo === 'me' ? me : assignedTo };

/** Data access for leads, their history and tasks. Every query is scoped by organizationId: the repository is the tenant boundary. */
export class LeadsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Leads ──
  findPage(organizationId: string, scope: WorkScope, q: ListLeadsQueryDto, me: string | null): Promise<[LeadRow[], number]> {
    const where: Prisma.LeadWhereInput = {
      organizationId,
      AND: [
        own(scope),
        q.search ? { OR: [{ name: ilike(q.search) }, { company: ilike(q.search) }, { email: ilike(q.search) }, { phone: ilike(q.search) }] } : {},
      ],
      ...(q.status ? { status: q.status } : {}),
      ...(q.priority ? { priority: q.priority } : {}),
      ...assignee(q.assignedTo, me),
    };
    return Promise.all([
      this.prisma.lead.findMany({ where, include: LEAD_INCLUDE, orderBy: sortArgs(q, LEAD_SORT, 'createdAt'), ...pageArgs(q) }),
      this.prisma.lead.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string, scope: WorkScope): Promise<LeadRow | null> {
    return this.prisma.lead.findFirst({ where: { id, organizationId, AND: [own(scope)] }, include: LEAD_INCLUDE });
  }

  create(organizationId: string, data: Omit<Prisma.LeadUncheckedCreateInput, 'organizationId'>): Promise<LeadRow> {
    return this.prisma.lead.create({ data: { organizationId, ...data }, include: LEAD_INCLUDE });
  }

  async update(organizationId: string, id: string, data: Prisma.LeadUncheckedUpdateManyInput): Promise<LeadRow> {
    await this.prisma.lead.updateMany({ where: { id, organizationId }, data });
    return (await this.prisma.lead.findFirst({ where: { id, organizationId }, include: LEAD_INCLUDE }))!;
  }

  delete(organizationId: string, id: string) {
    return this.prisma.lead.deleteMany({ where: { id, organizationId } });
  }

  // ── History ──
  addActivity(organizationId: string, leadId: string, userId: string | null, type: string, description: string, metadata?: Prisma.InputJsonValue) {
    return this.prisma.leadActivity.create({ data: { organizationId, leadId, userId, type, description, ...(metadata === undefined ? {} : { metadata }) } });
  }

  activities(organizationId: string, leadId: string, q: { page: number; pageSize: number; order: 'asc' | 'desc' }) {
    const where = { organizationId, leadId };
    return Promise.all([
      this.prisma.leadActivity.findMany({ where, orderBy: { createdAt: q.order }, ...pageArgs(q) }),
      this.prisma.leadActivity.count({ where }),
    ]);
  }

  // ── Tasks ──
  findTasksPage(organizationId: string, scope: WorkScope, q: ListTasksQueryDto, me: string | null): Promise<[TaskRow[], number]> {
    const where: Prisma.TaskWhereInput = {
      organizationId,
      AND: [own(scope), q.search ? { OR: [{ title: ilike(q.search) }, { description: ilike(q.search) }] } : {}],
      ...(q.status ? { status: q.status } : {}),
      ...(q.leadId ? { leadId: q.leadId } : {}),
      ...assignee(q.assignedTo, me),
    };
    return Promise.all([
      this.prisma.task.findMany({ where, include: TASK_INCLUDE, orderBy: sortArgs(q, TASK_SORT, 'createdAt'), ...pageArgs(q) }),
      this.prisma.task.count({ where }),
    ]);
  }

  findTaskById(organizationId: string, id: string, scope: WorkScope): Promise<TaskRow | null> {
    return this.prisma.task.findFirst({ where: { id, organizationId, AND: [own(scope)] }, include: TASK_INCLUDE });
  }

  createTask(organizationId: string, data: Omit<Prisma.TaskUncheckedCreateInput, 'organizationId'>): Promise<TaskRow> {
    return this.prisma.task.create({ data: { organizationId, ...data }, include: TASK_INCLUDE });
  }

  async updateTask(organizationId: string, id: string, data: Prisma.TaskUncheckedUpdateManyInput): Promise<TaskRow> {
    await this.prisma.task.updateMany({ where: { id, organizationId }, data });
    return (await this.prisma.task.findFirst({ where: { id, organizationId }, include: TASK_INCLUDE }))!;
  }

  deleteTask(organizationId: string, id: string) {
    return this.prisma.task.deleteMany({ where: { id, organizationId } });
  }
}
