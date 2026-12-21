import { BadRequestException, ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { RequestContext } from '#app/utils/request-context.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { paginated } from '#app/dto/common/pagination.js';
import { MemberDirectoryService } from '#app/services/members/member-directory.service.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { toUserSummary } from '#app/models/user-summary.js';
import type { CreateTeamDto, ListTeamsQueryDto, UpdateTeamDto } from '#app/dto/teams/team.dto.js';
import { assertInSector } from '#app/utils/sector-scope.js';
import { TeamsRepository, type TeamRow } from '#app/repositories/teams/teams.repository.js';

const MODULE = 'teams';

export function toTeamView(t: TeamRow) {
  return {
    id: t.id,
    name: t.name,
    description: t.description ?? null,
    department: t.department ? { id: t.department.id, name: t.department.name } : null,
    manager: toUserSummary(t.manager),
    memberCount: t._count.members,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}
export type TeamView = ReturnType<typeof toTeamView>;

const actorId = () => RequestContext.get()?.userId ?? null;
const uniq = (ids: (string | null | undefined)[]) => [...new Set(ids.filter((id): id is string => !!id))];

/**
 * Teams: unique names per organization, an optional department, a manager who must be an active
 * member (and is always a team member), and a member list. Being in a team gives access to its
 * department's agents, voices and knowledge, so people who are not organization owners only create
 * and change teams of their own departments. Every change is audited and published.
 */
export class TeamsService {
  constructor(
    private readonly repo: TeamsRepository,
    private readonly members: MemberDirectoryService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListTeamsQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    return paginated(rows.map(toTeamView), total, q);
  }

  async get(organizationId: string, id: string) {
    const team = await this.require(organizationId, id);
    const members = await this.repo.members(organizationId, id);
    return {
      ...toTeamView(team),
      members: members.map((m) => ({
        ...toUserSummary(m.user)!,
        membershipId: m.membership?.id ?? null,
        role: m.membership?.role ?? null,
        status: m.membership?.status ?? null,
        jobTitle: m.membership?.jobTitle ?? null,
        isManager: m.userId === team.managerUserId,
        addedAt: m.createdAt,
      })),
    };
  }

  async create(organizationId: string, dto: CreateTeamDto): Promise<TeamView> {
    if (dto.departmentId) assertInSector(dto.departmentId);
    await this.assertDepartment(organizationId, dto.departmentId);
    await this.members.assertActiveMembers(organizationId, [dto.managerUserId, ...(dto.memberIds ?? [])]);
    let created: TeamRow;
    try {
      created = await this.repo.create(organizationId, {
        name: dto.name,
        description: dto.description ?? null,
        departmentId: dto.departmentId ?? null,
        managerUserId: dto.managerUserId ?? null,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name);
      throw err;
    }
    // The manager always belongs to the team.
    await this.repo.addMembers(created.id, uniq([...(dto.memberIds ?? []), dto.managerUserId]), actorId());
    const team = (await this.repo.findById(organizationId, created.id))!;
    await this.audit.created(MODULE, 'Team', team, organizationId);
    this.events.publish('team.created', organizationId, { id: team.id, name: team.name }, { target: { type: 'team', id: team.id } });
    return toTeamView(team);
  }

  async update(organizationId: string, id: string, dto: UpdateTeamDto): Promise<TeamView> {
    const before = await this.changeable(organizationId, id);
    if (dto.departmentId && dto.departmentId !== before.departmentId) assertInSector(dto.departmentId);
    await this.assertDepartment(organizationId, dto.departmentId);
    await this.members.assertActiveMembers(organizationId, [dto.managerUserId, ...(dto.memberIds ?? [])]);
    let after: TeamRow;
    try {
      after = await this.repo.update(id, {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
        ...(dto.managerUserId !== undefined ? { managerUserId: dto.managerUserId } : {}),
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name!);
      throw err;
    }
    if (dto.memberIds) await this.repo.setMembers(id, uniq([...dto.memberIds, after.managerUserId]), actorId());
    else if (dto.managerUserId) await this.repo.addMembers(id, [dto.managerUserId], actorId());
    after = (await this.repo.findById(organizationId, id))!;
    await this.audit.updated(MODULE, 'Team', before, after, organizationId);
    this.events.publish('team.updated', organizationId, { id, name: after.name }, { target: { type: 'team', id } });
    return toTeamView(after);
  }

  /** Replaces the member list; the manager always stays a member. */
  async setMembers(organizationId: string, id: string, userIds: string[]) {
    const team = await this.changeable(organizationId, id);
    await this.members.assertActiveMembers(organizationId, userIds);
    const next = uniq([...userIds, team.managerUserId]);
    return this.changeMembers(organizationId, team, () => this.repo.setMembers(id, next, actorId()));
  }

  async addMembers(organizationId: string, id: string, userIds: string[]) {
    const team = await this.changeable(organizationId, id);
    await this.members.assertActiveMembers(organizationId, userIds);
    return this.changeMembers(organizationId, team, () => this.repo.addMembers(id, userIds, actorId()));
  }

  async removeMember(organizationId: string, id: string, userId: string) {
    const team = await this.changeable(organizationId, id);
    if (team.managerUserId === userId) {
      throw new BadRequestException({
        message: 'The team manager must stay a member. Assign another manager first.',
        code: 'TEAM_MANAGER_REQUIRED',
      });
    }
    const current = await this.repo.memberIds(id);
    if (!current.includes(userId)) {
      throw new NotFoundException({ message: 'This person is not a member of the team', code: 'TEAM_MEMBER_NOT_FOUND' });
    }
    return this.changeMembers(organizationId, team, () => this.repo.removeMember(id, userId).then(() => undefined));
  }

  async remove(organizationId: string, id: string) {
    const team = await this.changeable(organizationId, id);
    await this.repo.delete(id); // team memberships cascade; people stay in the organization
    await this.audit.deleted(MODULE, 'Team', team, organizationId);
    this.events.publish('team.deleted', organizationId, { id, name: team.name }, { target: { type: 'team', id } });
    return { success: true };
  }

  private async changeMembers(organizationId: string, team: TeamRow, apply: () => Promise<void>) {
    const before = (await this.repo.memberIds(team.id)).sort();
    await apply();
    const after = (await this.repo.memberIds(team.id)).sort();
    if (before.join() !== after.join()) {
      await this.audit.updated(MODULE, 'Team', { id: team.id, memberIds: before }, { id: team.id, memberIds: after }, organizationId);
      this.events.publish('team.members_changed', organizationId, { id: team.id, name: team.name, count: after.length }, {
        target: { type: 'team', id: team.id },
      });
    }
    return this.get(organizationId, team.id);
  }

  private async assertDepartment(organizationId: string, departmentId: string | null | undefined) {
    if (!departmentId) return;
    if (!(await this.repo.departmentExists(organizationId, departmentId))) {
      throw new BadRequestException({ message: 'Department not found', code: 'DEPARTMENT_NOT_FOUND', details: { field: 'departmentId' } });
    }
  }

  private async changeable(organizationId: string, id: string): Promise<TeamRow> {
    const team = await this.require(organizationId, id);
    if (team.departmentId) assertInSector(team.departmentId);
    return team;
  }

  private async require(organizationId: string, id: string): Promise<TeamRow> {
    const team = await this.repo.findById(organizationId, id);
    if (!team) throw new NotFoundException({ message: 'Team not found', code: 'TEAM_NOT_FOUND' });
    return team;
  }
}

function nameTaken(name: string) {
  return new ConflictException({ message: `A team named "${name}" already exists`, code: 'TEAM_EXISTS', details: { field: 'name' } });
}
