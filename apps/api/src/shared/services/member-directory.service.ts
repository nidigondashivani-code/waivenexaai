import { BadRequestException, Injectable } from '@nestjs/common';
import { MembersRepository } from '../models/repositories/members.repository.js';
import { toUserSummary, type UserSummary } from '../models/entities/user-summary.js';

/** Member checks and actor lookups shared by every Foundation module (provided by FoundationCoreModule). */
@Injectable()
export class MemberDirectoryService {
  constructor(private readonly members: MembersRepository) {}

  /**
   * Throws 400 MEMBER_NOT_FOUND unless every user id is an active member of the organization.
   * Used wherever a request references people (department heads, team managers, members…).
   */
  async assertActiveMembers(organizationId: string, userIds: (string | null | undefined)[]): Promise<void> {
    const ids = [...new Set(userIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return;
    const ok = new Set(await this.members.activeMemberIds(organizationId, ids));
    const missing = ids.filter((id) => !ok.has(id));
    if (missing.length) {
      throw new BadRequestException({
        message: 'Some people are not active members of this organization',
        code: 'MEMBER_NOT_FOUND',
        details: { userIds: missing },
      });
    }
  }

  /** Resolves actor user ids to summaries in one query (log rows store ids, not relations). */
  async loadActors(ids: (string | null | undefined)[]): Promise<Map<string, UserSummary>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (unique.length === 0) return new Map();
    const users = await this.members.userSummaries(unique);
    return new Map(users.map((u) => [u.id, toUserSummary(u)!]));
  }
}
