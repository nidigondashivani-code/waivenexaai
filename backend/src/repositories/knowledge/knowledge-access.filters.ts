import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { Scope } from '#app/interfaces/knowledge/knowledge.interfaces.js';

/**
 * Visibility rules as Prisma filters. Repositories apply them to every read, so a caller only ever
 * sees bases, collections and documents their organization, department, teams or ownership allow.
 */

export function baseFilter(scope: Scope, archived = false): Prisma.KnowledgeBaseWhereInput {
  return {
    organizationId: scope.organizationId, ...(archived ? {} : { archivedAt: null }),
    OR: [
      { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
      ...(scope.userId ? [{ ownerId: scope.userId }] : []),
      ...(scope.departmentId ? [{ visibility: 'DEPARTMENT' as const, departmentId: scope.departmentId }] : []),
    ],
  };
}

export function collectionFilter(scope: Scope): Prisma.KnowledgeCollectionWhereInput {
  return {
    OR: [
      { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
      ...(scope.userId ? [{ ownerId: scope.userId }] : []),
      ...(scope.departmentId ? [{ visibility: 'DEPARTMENT' as const, departmentId: scope.departmentId }] : []),
      { visibility: 'TEAM', teamId: { in: scope.teams } },
    ],
  };
}

export function documentFilter(scope: Scope, archived = false): Prisma.KnowledgeDocumentWhereInput {
  return { organizationId: scope.organizationId, base: baseFilter(scope, archived),
    OR: [{ collectionId: null }, { collection: collectionFilter(scope) }] };
}
