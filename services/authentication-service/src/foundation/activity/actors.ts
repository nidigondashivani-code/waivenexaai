import type { PrismaService } from '../../prisma/prisma.service.js';
import { USER_SUMMARY_SELECT, toUserSummary, type UserSummary } from '../shared/user-summary.js';

/** Resolves actor user ids to summaries in one query (log rows store ids, not relations). */
export async function loadActors(prisma: PrismaService, ids: (string | null | undefined)[]): Promise<Map<string, UserSummary>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (unique.length === 0) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: unique } }, select: USER_SUMMARY_SELECT });
  return new Map(users.map((u) => [u.id, toUserSummary(u)!]));
}
