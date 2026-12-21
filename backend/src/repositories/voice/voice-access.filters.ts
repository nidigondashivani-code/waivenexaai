import { Prisma } from '#app/prisma/generated/prisma/client.js';
import { currentSector, manageableWhere, visibleWhere, type SectorScope } from '#app/utils/sector-scope.js';

/**
 * Sector rules as Prisma filters, for the voice tables that do not follow the plain "department or
 * creator" shape of utils/sector-scope.ts.
 */

/** Clones: shared with the organization, with the caller's sector, with the caller, or made by them. */
export function visibleClone(scope: SectorScope = currentSector()): Prisma.VoiceCloneWhereInput {
  if (scope.all) return {};
  return {
    OR: [
      { visibility: 'ORGANIZATION' },
      { visibility: 'TEAM', ...visibleWhere({ ...scope, userId: null }) },
      ...(scope.userId ? [{ createdById: scope.userId }, { sharedUserIds: { has: scope.userId } }] : []),
    ],
  };
}

/** Library voices: every provider voice, and cloned voices only when the clone is visible. */
export function visibleVoice(scope: SectorScope = currentSector()): Prisma.VoiceWhereInput {
  return scope.all ? {} : { OR: [{ clone: { is: null } }, { clone: { is: visibleClone(scope) } }] };
}

/** Generated speech: by the caller's agents, or requested by the caller. */
export function visibleGeneration(scope: SectorScope = currentSector()): Prisma.VoiceGenerationWhereInput {
  if (scope.all) return {};
  return { OR: [{ agent: { is: manageableWhere(scope) } }, ...(scope.userId ? [{ userId: scope.userId }] : [])] };
}

export function visibleRecording(scope: SectorScope = currentSector()): Prisma.VoiceRecordingWhereInput {
  if (scope.all) return {};
  const agent = { is: { agent: { is: manageableWhere(scope) } } };
  return { OR: [{ session: agent }, { call: agent }] };
}

/** The caller's agents, as a raw SQL condition on an agent id column. */
export function managedAgentSql(column: Prisma.Sql, organizationId: string, scope: SectorScope = currentSector()): Prisma.Sql {
  if (scope.all) return Prisma.empty;
  return Prisma.sql`AND ${column} IN (SELECT id FROM voice_agents WHERE "organizationId" = ${organizationId}::uuid
    AND ("departmentId" = ANY(${[...scope.departmentIds]}::uuid[]) OR "createdById" = ${scope.userId}::uuid))`;
}
