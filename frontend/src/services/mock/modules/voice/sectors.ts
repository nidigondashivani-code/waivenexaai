/**
 * Mock Voice Platform: sector workspaces (`/voice/sectors`) and the owner's on/off switch for
 * agents, voices and knowledge (`/voice/:kind/:id/enabled`).
 */
import type { VoiceSectors } from "@/features/voice-platform/shared/models/types";
import { badRequest, notFound } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logAudit } from "@/services/mock/core/logs";
import { assertOwnerOnly, canManage, sectorIds, seesEverySector } from "@/services/mock/core/sector";
import type { MockDb } from "@/services/mock/core/tables";
import { ofOrg, voiceTables } from "./tables";

/** Calls, conversations and recordings are customer data: visible only with their agent's sector. */
export function ofManagedAgent(ctx: OrgContext): (row: { agentId: string | null }) => boolean {
  if (seesEverySector(ctx)) return () => true;
  const ids = new Set(ofOrg(voiceTables.agents(ctx.db), ctx.organizationId).filter((a) => canManage(ctx, a)).map((a) => a.id));
  return (row) => !!row.agentId && ids.has(row.agentId);
}

/** A copy of the database holding only the caller's agents and their activity, for dashboards and reports. */
export function scopedDb(ctx: OrgContext): MockDb {
  if (seesEverySector(ctx)) return ctx.db;
  const { db } = ctx;
  const mine = ofManagedAgent(ctx);
  return {
    ...db,
    voiceAgents: voiceTables.agents(db).filter((a) => canManage(ctx, a)),
    voiceCalls: voiceTables.calls(db).filter(mine),
    voiceRecordings: voiceTables.recordings(db).filter(mine),
    voiceUsage: voiceTables.usage(db).filter(mine),
    voiceClones: voiceTables.clones(db).filter((c) => canManage(ctx, c)),
  } as MockDb;
}

const KINDS = {
  agents: { table: voiceTables.agents, entityType: "VoiceAgent" },
  profiles: { table: voiceTables.profiles, entityType: "VoiceProfile" },
  clones: { table: voiceTables.clones, entityType: "VoiceClone" },
  knowledge: { table: voiceTables.knowledge, entityType: "VoiceKnowledgeSource" },
} as const;

function routes(r: Router) {
  r.org.get(
    "/voice/sectors",
    (ctx): VoiceSectors => {
      const { db, organizationId } = ctx;
      const every = seesEverySector(ctx);
      const mine = sectorIds(ctx);
      const count = (rows: { organizationId: string; departmentId?: string | null }[], id: string) => rows.filter((x) => x.organizationId === organizationId && x.departmentId === id).length;
      return {
        everySector: every,
        defaultSectorId: every ? null : (mine[0] ?? null),
        items: db.departments
          .filter((d) => d.organizationId === organizationId && (every || mine.includes(d.id)))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((d) => ({
            id: d.id,
            name: d.name,
            description: d.description ?? null,
            memberCount: db.memberships.filter((m) => m.organizationId === organizationId && m.departmentId === d.id).length,
            agents: count(voiceTables.agents(db), d.id),
            publishedAgents: count(voiceTables.agents(db).filter((a) => a.status === "PUBLISHED"), d.id),
            voiceProfiles: count(voiceTables.profiles(db), d.id),
            knowledgeSources: count(voiceTables.knowledge(db), d.id),
          })),
      };
    },
    { permission: "voice:read" },
  );

  for (const [kind, { table, entityType }] of Object.entries(KINDS)) {
    r.org.patch(
      `/voice/${kind}/:id/enabled`,
      (ctx) => {
        assertOwnerOnly(ctx, "switch agents, voices and knowledge on or off");
        const { enabled } = (ctx.body ?? {}) as { enabled?: unknown };
        if (typeof enabled !== "boolean") throw badRequest("enabled must be a boolean value", "VALIDATION_FAILED");
        const row = (table(ctx.db) as { id: string; organizationId: string; enabled?: boolean }[]).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
        if (!row) throw notFound("Resource", "RESOURCE_NOT_FOUND");
        const before = row.enabled !== false;
        row.enabled = enabled;
        if (before !== enabled) logAudit(ctx, { module: "Voice Studio", action: "UPDATE", entityType, entityId: row.id, oldValue: { enabled: before }, newValue: { enabled } });
        return { id: row.id, enabled };
      },
      { permission: "voice:create" },
    );
  }
}

const mockModule: MockModule = { name: "voice-sectors", routes };

export { mockModule as module };
