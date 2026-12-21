import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { Scope } from '#app/interfaces/knowledge/knowledge.interfaces.js';

/**
 * Visibility rules as Prisma filters. Repositories apply them to every read, so a caller only ever
 * sees bases, collections and documents their organization, departments, teams or ownership allow.
 */

type Owned = { ownerId: string; departmentId: string | null };

/** Who may change a base and what is in it: an organization owner, its owner, and people of its department. */
export const canWriteBase = (scope: Scope, base: Owned): boolean =>
  scope.all || (!!scope.userId && base.ownerId === scope.userId) || (!!base.departmentId && scope.departmentIds.includes(base.departmentId));

export function baseFilter(scope: Scope, archived = false): Prisma.KnowledgeBaseWhereInput {
  return {
    organizationId: scope.organizationId, ...(archived ? {} : { archivedAt: null }),
    ...(scope.all ? {} : { OR: [
      { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
      ...(scope.userId ? [{ ownerId: scope.userId }] : []),
      { visibility: 'DEPARTMENT' as const, departmentId: { in: [...scope.departmentIds] } },
    ] }),
  };
}

export function collectionFilter(scope: Scope): Prisma.KnowledgeCollectionWhereInput {
  if (scope.all) return {};
  return {
    OR: [
      { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
      ...(scope.userId ? [{ ownerId: scope.userId }] : []),
      { visibility: 'DEPARTMENT', departmentId: { in: [...scope.departmentIds] } },
      { visibility: 'TEAM', teamId: { in: scope.teams } },
    ],
  };
}

export function documentFilter(scope: Scope, archived = false): Prisma.KnowledgeDocumentWhereInput {
  return { organizationId: scope.organizationId, base: baseFilter(scope, archived),
    OR: [{ collectionId: null }, { collection: collectionFilter(scope) }] };
}
