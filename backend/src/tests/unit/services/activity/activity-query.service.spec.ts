import type { PrismaService } from '#app/prisma/prisma.service.js';
import { ActivityQueryService } from '#app/services/activity/activity-query.service.js';
import { ActivityRepository } from '#app/repositories/activity/activity.repository.js';
import { MembersRepository } from '#app/repositories/members/members.repository.js';
import { MemberDirectoryService } from '#app/services/members/member-directory.service.js';

const row = (id: string, organizationId: string | null, minute: number, actorUserId: string | null = null) => ({
  id, organizationId, actorUserId, category: 'USER', action: 'x', description: id, createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
});
type Row = ReturnType<typeof row>;
type Where = { organizationId: string | null; actorUserId?: { in: string[] } };

function service(rows: Row[], members: string[]) {
  const prisma = {
    membership: { findMany: async () => members.map((userId) => ({ userId })) },
    user: { findMany: async () => [] },
    activityLog: {
      findMany: async ({ where, take }: { where: Where; take: number }) =>
        rows
          .filter((r) => r.organizationId === where.organizationId && (!where.actorUserId || where.actorUserId.in.includes(r.actorUserId ?? '')))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
          .slice(0, take),
    },
  };
  const db = prisma as unknown as PrismaService;
  return new ActivityQueryService(new ActivityRepository(db), new MemberDirectoryService(new MembersRepository(db)));
}

describe('ActivityQueryService.recent', () => {
  const rows = [
    row('1', 'org-a', 1),
    row('2', null, 2, 'member'),
    row('3', 'org-a', 3),
    row('4', null, 4, 'member'),
    row('5', 'org-b', 5),
    row('6', null, 6, 'outsider'),
    row('7', 'org-a', 4),
  ];

  it("merges the organization's entries with its members' sign-ins, newest first", async () => {
    const recent = await service(rows, ['member']).recent('org-a', 4);
    expect(recent.map((r) => r.id)).toEqual(['7', '4', '3', '2']);
  });

  it('never includes other organizations or people outside this one', async () => {
    const recent = await service(rows, ['member']).recent('org-a', 50);
    expect(recent.map((r) => r.id).sort()).toEqual(['1', '2', '3', '4', '7']);
  });
});
