import { ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { paginated } from '#app/dto/common/pagination.js';
import { MemberDirectoryService } from '#app/services/members/member-directory.service.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { toUserSummary } from '#app/models/user-summary.js';
import { assertEverySector, assertInSector } from '#app/utils/sector-scope.js';
import { DepartmentsRepository, type DepartmentRow } from '#app/repositories/departments/departments.repository.js';
import type { CreateDepartmentDto, ListDepartmentsQueryDto, UpdateDepartmentDto } from '#app/dto/departments/department.dto.js';

const MODULE = 'departments';

export function toDepartmentView(d: DepartmentRow) {
  return {
    id: d.id,
    name: d.name,
    description: d.description ?? null,
    head: toUserSummary(d.head),
    memberCount: d._count.members,
    teamCount: d._count.teams,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}
export type DepartmentView = ReturnType<typeof toDepartmentView>;

/**
 * Service layer: business rules (unique names, heads and members must be active members),
 * then audit + domain event for every change. Controllers stay thin; repositories stay dumb.
 */
export class DepartmentsService {
  constructor(
    private readonly repo: DepartmentsRepository,
    private readonly members: MemberDirectoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListDepartmentsQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    return paginated(rows.map(toDepartmentView), total, q);
  }

  async get(organizationId: string, id: string) {
    const dept = await this.require(organizationId, id);
    const members = await this.repo.members(organizationId, id);
    return {
      ...toDepartmentView(dept),
      members: members.map((m) => ({
        ...toUserSummary(m.user)!,
        membershipId: m.id,
        role: m.role,
        status: m.status,
        jobTitle: m.jobTitle ?? null,
      })),
    };
  }

  async create(organizationId: string, dto: CreateDepartmentDto): Promise<DepartmentView> {
    await this.members.assertActiveMembers(organizationId, [dto.headUserId, ...(dto.memberIds ?? [])]);
    let created: DepartmentRow;
    try {
      created = await this.repo.create(organizationId, {
        name: dto.name,
        description: dto.description ?? null,
        headUserId: dto.headUserId ?? null,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name);
      throw err;
    }
    // The head always belongs to the department.
    const memberIds = [...new Set([...(dto.memberIds ?? []), ...(dto.headUserId ? [dto.headUserId] : [])])];
    await this.repo.addMembers(organizationId, created.id, memberIds);
    const dept = (await this.repo.findById(organizationId, created.id))!;
    await this.audit.created(MODULE, 'Department', dept, organizationId);
    this.events.publish('department.created', organizationId, { id: dept.id, name: dept.name }, { target: { type: 'department', id: dept.id } });
    return toDepartmentView(dept);
  }

  async update(organizationId: string, id: string, dto: UpdateDepartmentDto): Promise<DepartmentView> {
    const before = await this.require(organizationId, id);
    assertInSector(id);
    if (dto.memberIds || dto.headUserId !== undefined) assertEverySector('assign people to departments');
    await this.members.assertActiveMembers(organizationId, [dto.headUserId, ...(dto.memberIds ?? [])]);
    let after: DepartmentRow;
    try {
      after = await this.repo.update(id, {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.headUserId !== undefined ? { headUserId: dto.headUserId } : {}),
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name!);
      throw err;
    }
    if (dto.memberIds) await this.repo.setMembers(organizationId, id, [...new Set([...dto.memberIds, ...(after.headUserId ? [after.headUserId] : [])])]);
    else if (dto.headUserId) await this.repo.addMembers(organizationId, id, [dto.headUserId]);
    after = (await this.repo.findById(organizationId, id))!;
    await this.audit.updated(MODULE, 'Department', before, after, organizationId);
    this.events.publish('department.updated', organizationId, { id, name: after.name }, { target: { type: 'department', id } });
    return toDepartmentView(after);
  }

  async setMembers(organizationId: string, id: string, userIds: string[]) {
    const dept = await this.require(organizationId, id);
    assertEverySector('assign people to departments');
    await this.members.assertActiveMembers(organizationId, userIds);
    const before = (await this.repo.members(organizationId, id)).map((m) => m.userId).sort();
    const next = [...new Set([...userIds, ...(dept.headUserId ? [dept.headUserId] : [])])];
    await this.repo.setMembers(organizationId, id, next);
    await this.audit.updated(MODULE, 'Department', { id, memberIds: before }, { id, memberIds: [...next].sort() }, organizationId);
    this.events.publish('department.members_changed', organizationId, { id, name: dept.name, count: next.length }, {
      target: { type: 'department', id },
    });
    return this.get(organizationId, id);
  }

  async remove(organizationId: string, id: string) {
    const dept = await this.require(organizationId, id);
    await this.repo.delete(id); // members and teams are detached (ON DELETE SET NULL)
    await this.audit.deleted(MODULE, 'Department', dept, organizationId);
    this.events.publish('department.deleted', organizationId, { id, name: dept.name }, { target: { type: 'department', id } });
    return { success: true };
  }

  private async require(organizationId: string, id: string): Promise<DepartmentRow> {
    const dept = await this.repo.findById(organizationId, id);
    if (!dept) throw new NotFoundException({ message: 'Department not found', code: 'DEPARTMENT_NOT_FOUND' });
    return dept;
  }
}

function nameTaken(name: string) {
  return new ConflictException({ message: `A department named "${name}" already exists`, code: 'DEPARTMENT_EXISTS' });
}
