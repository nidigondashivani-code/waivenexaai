import { ForbiddenException, NotFoundException } from '#app/utils/http-exceptions.js';
import { paginated } from '#app/dto/common/pagination.js';
import type { DomainEventsService } from '#app/events/domain-events.service.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { MemberDirectoryService } from '#app/services/members/member-directory.service.js';
import { toUserSummary } from '#app/models/user-summary.js';
import type { Actor } from '#app/helpers/request.js';
import type { LeadRow, LeadsRepository, TaskRow, WorkScope } from '#app/repositories/leads/leads.repository.js';
import {
  LEAD_CLOSED_STATUSES, type AssignLeadDto, type CloseLeadDto, type CreateLeadDto, type CreateTaskDto, type LeadTimelineQueryDto,
  type ListLeadsQueryDto, type ListTasksQueryDto, type UpdateLeadDto, type UpdateTaskDto,
} from '#app/dto/leads/lead.dto.js';

const MODULE = 'crm';
const isClosed = (status: string) => (LEAD_CLOSED_STATUSES as readonly string[]).includes(status);

export function toLeadView(l: LeadRow) {
  return {
    id: l.id,
    name: l.name,
    company: l.company ?? null,
    phone: l.phone ?? null,
    email: l.email ?? null,
    status: l.status,
    priority: l.priority,
    notes: l.notes ?? null,
    source: l.source ?? null,
    assignedEmployee: toUserSummary(l.assignedEmployee),
    createdById: l.createdById ?? null,
    taskCount: l._count.tasks,
    closed: isClosed(l.status),
    closedAt: l.closedAt ?? null,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}
export type LeadView = ReturnType<typeof toLeadView>;

export function toTaskView(t: TaskRow) {
  return {
    id: t.id,
    title: t.title,
    description: t.description ?? null,
    status: t.status,
    lead: t.lead ? { id: t.lead.id, name: t.lead.name } : null,
    assignedEmployee: toUserSummary(t.assignedEmployee),
    createdById: t.createdById ?? null,
    dueAt: t.dueAt ?? null,
    completedAt: t.completedAt ?? null,
    overdue: t.status !== 'DONE' && !!t.dueAt && t.dueAt.getTime() < Date.now(),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}
export type TaskView = ReturnType<typeof toTaskView>;

/**
 * Leads and tasks (the CRM). Owners, and anyone who may assign work, see the whole organization;
 * employees see what is assigned to them or what they created. Every change is written to the lead's
 * history, the audit log and the activity log.
 */
export class LeadsService {
  constructor(
    private readonly repo: LeadsRepository,
    private readonly members: MemberDirectoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  private scope(actor: Actor, managePermission: 'lead:assign' | 'task:create'): WorkScope {
    if (actor.permissions.has(managePermission)) return { onlyUserId: null };
    if (!actor.userId) throw new ForbiddenException({ message: `This API key needs the ${managePermission} scope`, code: 'API_KEY_SCOPE_MISSING' });
    return { onlyUserId: actor.userId };
  }

  private async requireLead(organizationId: string, id: string, actor: Actor): Promise<LeadRow> {
    const lead = await this.repo.findById(organizationId, id, this.scope(actor, 'lead:assign'));
    if (!lead) throw new NotFoundException({ message: 'Lead not found', code: 'LEAD_NOT_FOUND' });
    return lead;
  }

  private target = (id: string) => ({ target: { type: 'lead', id } });

  // ── Leads ───────────────────────────────────────────────────────────────

  async list(organizationId: string, actor: Actor, q: ListLeadsQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, this.scope(actor, 'lead:assign'), q, actor.userId);
    return paginated(rows.map(toLeadView), total, q);
  }

  async get(organizationId: string, actor: Actor, id: string): Promise<LeadView> {
    return toLeadView(await this.requireLead(organizationId, id, actor));
  }

  async create(organizationId: string, actor: Actor, dto: CreateLeadDto): Promise<LeadView> {
    const mayAssign = actor.permissions.has('lead:assign');
    if (dto.assignedEmployeeId && dto.assignedEmployeeId !== actor.userId && !mayAssign) {
      throw new ForbiddenException({ message: 'You can only create leads for yourself', code: 'LEAD_ASSIGN_FORBIDDEN' });
    }
    // Employees keep the leads they bring in; whoever assigns work may leave a lead unassigned.
    const assignedEmployeeId = dto.assignedEmployeeId ?? (mayAssign ? null : actor.userId);
    await this.members.assertActiveMembers(organizationId, [assignedEmployeeId]);
    const lead = await this.repo.create(organizationId, {
      name: dto.name,
      company: dto.company || null,
      phone: dto.phone || null,
      email: dto.email ? dto.email.toLowerCase() : null,
      priority: dto.priority ?? 'MEDIUM',
      notes: dto.notes || null,
      source: dto.source || null,
      assignedEmployeeId,
      createdById: actor.userId,
    });
    await this.repo.addActivity(organizationId, lead.id, actor.userId, 'CREATED', 'Lead created');
    if (lead.assignedEmployee) {
      await this.repo.addActivity(organizationId, lead.id, actor.userId, 'ASSIGNED', `Assigned to ${lead.assignedEmployee.name}`, { employeeId: lead.assignedEmployee.id });
    }
    await this.audit.created(MODULE, 'Lead', lead, organizationId);
    this.events.publish('lead.created', organizationId, { id: lead.id, name: lead.name }, this.target(lead.id));
    return toLeadView(lead);
  }

  async update(organizationId: string, actor: Actor, id: string, dto: UpdateLeadDto): Promise<LeadView> {
    const before = await this.requireLead(organizationId, id, actor);
    if (dto.assignedEmployeeId !== undefined && dto.assignedEmployeeId !== before.assignedEmployeeId) {
      throw new ForbiddenException({ message: 'Use the assign endpoint to change who works on a lead', code: 'LEAD_ASSIGN_FORBIDDEN' });
    }
    const patch = {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.company !== undefined ? { company: dto.company || null } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone || null } : {}),
      ...(dto.email !== undefined ? { email: dto.email ? dto.email.toLowerCase() : null } : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes || null } : {}),
      ...(dto.source !== undefined ? { source: dto.source || null } : {}),
      // Moving a closed lead back to an open status reopens it.
      ...(dto.status !== undefined ? { status: dto.status, closedAt: null } : {}),
    };
    const after = await this.repo.update(organizationId, id, patch);
    const changed = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => k !== 'closedAt' && before[k as keyof LeadRow] !== after[k as keyof LeadRow]);
    if (dto.status !== undefined && dto.status !== before.status) {
      const reopened = isClosed(before.status);
      await this.repo.addActivity(organizationId, id, actor.userId, reopened ? 'REOPENED' : 'STATUS_CHANGED', `Status changed from ${before.status} to ${after.status}`, { from: before.status, to: after.status });
      this.events.publish('lead.status_changed', organizationId, { id, name: after.name, from: before.status, to: after.status }, this.target(id));
    }
    const fields = changed.filter((k) => k !== 'status');
    if (fields.length) {
      await this.repo.addActivity(organizationId, id, actor.userId, 'UPDATED', `Updated ${fields.join(', ')}`, { fields });
      this.events.publish('lead.updated', organizationId, { id, name: after.name, fields }, this.target(id));
    }
    await this.audit.updated(MODULE, 'Lead', before, after, organizationId);
    return toLeadView(after);
  }

  async assign(organizationId: string, actor: Actor, id: string, dto: AssignLeadDto): Promise<LeadView> {
    const before = await this.requireLead(organizationId, id, actor);
    if (dto.employeeId === before.assignedEmployeeId) return toLeadView(before);
    await this.members.assertActiveMembers(organizationId, [dto.employeeId]);
    const after = await this.repo.update(organizationId, id, { assignedEmployeeId: dto.employeeId });
    await this.repo.addActivity(
      organizationId, id, actor.userId, 'ASSIGNED',
      after.assignedEmployee ? `Assigned to ${after.assignedEmployee.name}` : 'Unassigned',
      { from: before.assignedEmployeeId, to: dto.employeeId },
    );
    await this.audit.updated(MODULE, 'Lead', before, after, organizationId);
    this.events.publish(
      'lead.assigned', organizationId,
      { id, name: after.name, employeeId: dto.employeeId, employeeName: after.assignedEmployee?.name ?? null, employeeEmail: after.assignedEmployee?.email ?? null },
      this.target(id),
    );
    return toLeadView(after);
  }

  async close(organizationId: string, actor: Actor, id: string, dto: CloseLeadDto): Promise<LeadView> {
    const before = await this.requireLead(organizationId, id, actor);
    const after = await this.repo.update(organizationId, id, { status: dto.outcome, closedAt: new Date() });
    await this.repo.addActivity(organizationId, id, actor.userId, 'CLOSED', `Closed as ${dto.outcome}${dto.note ? `: ${dto.note}` : ''}`, { outcome: dto.outcome, from: before.status });
    await this.audit.updated(MODULE, 'Lead', before, after, organizationId);
    this.events.publish('lead.closed', organizationId, { id, name: after.name, outcome: dto.outcome }, this.target(id));
    return toLeadView(after);
  }

  async addNote(organizationId: string, actor: Actor, id: string, note: string) {
    await this.requireLead(organizationId, id, actor);
    const row = await this.repo.addActivity(organizationId, id, actor.userId, 'NOTE', note);
    this.events.publish('lead.note_added', organizationId, { id }, this.target(id));
    const actors = await this.members.loadActors([row.userId]);
    return { id: row.id, type: row.type, description: row.description, metadata: null, user: row.userId ? (actors.get(row.userId) ?? null) : null, createdAt: row.createdAt };
  }

  /** The lead's history, oldest first by default (`order=desc` for an activity feed). */
  async timeline(organizationId: string, actor: Actor, id: string, q: LeadTimelineQueryDto) {
    await this.requireLead(organizationId, id, actor);
    const [rows, total] = await this.repo.activities(organizationId, id, q);
    const actors = await this.members.loadActors(rows.map((r) => r.userId));
    return paginated(
      rows.map((r) => ({ id: r.id, type: r.type, description: r.description, metadata: r.metadata ?? null, user: r.userId ? (actors.get(r.userId) ?? null) : null, createdAt: r.createdAt })),
      total,
      q,
    );
  }

  async remove(organizationId: string, actor: Actor, id: string): Promise<{ success: true }> {
    const lead = await this.requireLead(organizationId, id, actor);
    await this.repo.delete(organizationId, id);
    await this.audit.deleted(MODULE, 'Lead', lead, organizationId);
    this.events.publish('lead.deleted', organizationId, { id, name: lead.name }, this.target(id));
    return { success: true };
  }

  // ── Tasks ───────────────────────────────────────────────────────────────

  private async requireTask(organizationId: string, id: string, actor: Actor): Promise<TaskRow> {
    const task = await this.repo.findTaskById(organizationId, id, this.scope(actor, 'task:create'));
    if (!task) throw new NotFoundException({ message: 'Task not found', code: 'TASK_NOT_FOUND' });
    return task;
  }

  async listTasks(organizationId: string, actor: Actor, q: ListTasksQueryDto) {
    const [rows, total] = await this.repo.findTasksPage(organizationId, this.scope(actor, 'task:create'), q, actor.userId);
    return paginated(rows.map(toTaskView), total, q);
  }

  async getTask(organizationId: string, actor: Actor, id: string): Promise<TaskView> {
    return toTaskView(await this.requireTask(organizationId, id, actor));
  }

  async createTask(organizationId: string, actor: Actor, dto: CreateTaskDto): Promise<TaskView> {
    await this.members.assertActiveMembers(organizationId, [dto.assignedEmployeeId]);
    if (dto.leadId) await this.requireLead(organizationId, dto.leadId, actor);
    const task = await this.repo.createTask(organizationId, {
      title: dto.title,
      description: dto.description || null,
      leadId: dto.leadId ?? null,
      assignedEmployeeId: dto.assignedEmployeeId ?? null,
      dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
      createdById: actor.userId,
    });
    await this.audit.created(MODULE, 'Task', task, organizationId);
    this.events.publish(
      'task.created', organizationId,
      { id: task.id, title: task.title, employeeId: task.assignedEmployeeId, employeeEmail: task.assignedEmployee?.email ?? null },
      { target: { type: 'task', id: task.id } },
    );
    return toTaskView(task);
  }

  /** Employees may change the status of their own tasks; everything else needs task:create. */
  async updateTask(organizationId: string, actor: Actor, id: string, dto: UpdateTaskDto): Promise<TaskView> {
    const before = await this.requireTask(organizationId, id, actor);
    const manages = actor.permissions.has('task:create');
    const onlyStatus = Object.entries(dto).every(([k, v]) => k === 'status' || v === undefined);
    if (!manages && !onlyStatus) {
      throw new ForbiddenException({ message: 'You can only change the status of your tasks', code: 'TASK_UPDATE_FORBIDDEN' });
    }
    if (dto.assignedEmployeeId !== undefined) await this.members.assertActiveMembers(organizationId, [dto.assignedEmployeeId]);
    if (dto.leadId) await this.requireLead(organizationId, dto.leadId, actor);
    const done = dto.status === 'DONE' && before.status !== 'DONE';
    const after = await this.repo.updateTask(organizationId, id, {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.description !== undefined ? { description: dto.description || null } : {}),
      ...(dto.leadId !== undefined ? { leadId: dto.leadId } : {}),
      ...(dto.assignedEmployeeId !== undefined ? { assignedEmployeeId: dto.assignedEmployeeId } : {}),
      ...(dto.dueAt !== undefined ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null } : {}),
      ...(dto.status !== undefined ? { status: dto.status, completedAt: dto.status === 'DONE' ? (before.completedAt ?? new Date()) : null } : {}),
    });
    await this.audit.updated(MODULE, 'Task', before, after, organizationId);
    const target = { target: { type: 'task', id } };
    if (done) {
      if (after.leadId) await this.repo.addActivity(organizationId, after.leadId, actor.userId, 'UPDATED', `Task completed: ${after.title}`, { taskId: id });
      this.events.publish('task.completed', organizationId, { id, title: after.title }, target);
    } else {
      this.events.publish('task.updated', organizationId, { id, title: after.title }, target);
    }
    return toTaskView(after);
  }

  completeTask(organizationId: string, actor: Actor, id: string): Promise<TaskView> {
    return this.updateTask(organizationId, actor, id, { status: 'DONE' });
  }

  async removeTask(organizationId: string, actor: Actor, id: string): Promise<{ success: true }> {
    const task = await this.requireTask(organizationId, id, actor);
    await this.repo.deleteTask(organizationId, id);
    await this.audit.deleted(MODULE, 'Task', task, organizationId);
    this.events.publish('task.deleted', organizationId, { id, title: task.title }, { target: { type: 'task', id } });
    return { success: true };
  }
}
