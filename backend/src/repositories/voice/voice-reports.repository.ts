import { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { ofManagedAgent, visibleWhere } from '#app/utils/sector-scope.js';
import { managedAgentSql, visibleClone, visibleRecording, visibleVoice } from './voice-access.filters.js';

/** Calls per local hour, from {@link VoiceReportsRepository.callsByLocalHour}. */
export type HourBucket = { day: string; hour: number; calls: number; cost: number; seconds: number; answered: number; talk: number };

/** Calls per local day / agent / language / status, from {@link VoiceReportsRepository.callCounts}. */
export type CallCount = { day: string; calls: number; successful: number; transfers: number; escalations: number;
  seconds: number; talk: number; answered: number; rated: number; rating: number; cost: number };
export type CallCountRow = CallCount & { agent: string | null; name: string | null; language: string; status: string };

/** Provider usage per local day / provider / error code, from {@link VoiceReportsRepository.usageEvents}. */
export type UsageEventRow = { day: string; key: string | null; name: string | null; code: string | null;
  requests: number; characters: number; cost: number; errors: number; latency: number; samples: number };

/**
 * Read-only aggregates behind the voice dashboard and voice analytics. The raw queries group in the
 * organization's timezone (Prisma stores UTC wall time), including DST changes. People who are not
 * owners get the figures of the agents they manage.
 */
export class VoiceReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  organizationTimezone(organizationId: string) {
    return this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
  }

  // Dashboard

  activeAgents(organizationId: string) {
    return this.prisma.voiceAgent.findMany({ where: { organizationId, status: { not: 'ARCHIVED' }, ...visibleWhere() }, select: { status: true, languages: true } });
  }

  providers(organizationId: string) {
    return this.prisma.voiceProvider.findMany({ where: { organizationId }, select: { name: true, key: true, enabled: true, status: true, healthStatus: true, latencyMs: true } });
  }

  countVoices(organizationId: string) {
    return this.prisma.voice.count({ where: { organizationId, ...visibleVoice() } });
  }

  countProfiles(organizationId: string) {
    return this.prisma.voiceProfile.count({ where: { organizationId, ...visibleWhere() } });
  }

  clones(organizationId: string) {
    return this.prisma.voiceClone.findMany({ where: { organizationId, ...visibleClone() }, select: { status: true, samples: true } });
  }

  recordingBytes(organizationId: string) {
    return this.prisma.voiceRecording.aggregate({ where: { organizationId, ...visibleRecording() }, _sum: { sizeBytes: true } });
  }

  subscriptionPlan(organizationId: string) {
    return this.prisma.subscription.findUnique({ where: { organizationId }, select: { planKey: true } });
  }

  /** Finished calls grouped by local day and hour, for local days `from`..`to` (YYYY-MM-DD) in `zone`. */
  callsByLocalHour(organizationId: string, zone: string, from: string, to: string) {
    return this.prisma.$queryRaw<HourBucket[]>`
        SELECT localtime_at::date::text AS day, extract(hour from localtime_at)::int AS hour,
          count(*)::int AS calls, sum(cost)::float8 AS cost, sum(duration)::float8 AS seconds,
          count(*) FILTER (WHERE duration > 0 AND status <> 'VOICEMAIL')::int AS answered,
          sum(CASE WHEN duration > 0 AND status <> 'VOICEMAIL' THEN duration ELSE 0 END)::float8 AS talk
        FROM (
          SELECT coalesce("startedAt", "queuedAt", "createdAt") AT TIME ZONE 'UTC' AT TIME ZONE ${zone} AS localtime_at,
            cost, "durationSec" AS duration, status
          FROM voice_calls WHERE "organizationId" = ${organizationId}::uuid
            AND coalesce("startedAt", "queuedAt", "createdAt") >= (${from}::date::timestamp AT TIME ZONE ${zone} AT TIME ZONE 'UTC')
            AND coalesce("startedAt", "queuedAt", "createdAt") < ((${to}::date + 1)::timestamp AT TIME ZONE ${zone} AT TIME ZONE 'UTC')
            AND status NOT IN ('SCHEDULED','QUEUED','RINGING') ${managedAgentSql(Prisma.sql`"agentId"`, organizationId)}
        ) c
        GROUP BY 1,2`;
  }

  /** Queued or ringing calls, plus calls scheduled within the next 24 hours. */
  countPendingCalls(organizationId: string) {
    return this.prisma.voiceCall.count({ where: { organizationId, ...ofManagedAgent(), OR: [
      { status: { in: ['QUEUED', 'RINGING'] } },
      { status: 'SCHEDULED', scheduledAt: { gte: new Date(), lt: new Date(Date.now() + 86400000) } },
    ] } });
  }

  countActiveCalls(organizationId: string) {
    return this.prisma.voiceCall.count({ where: { organizationId, status: 'IN_PROGRESS', ...ofManagedAgent() } });
  }

  // Analytics

  /** Finished calls since local day `since` (YYYY-MM-DD in `zone`), grouped by local day, agent, language and status. */
  callCounts(organizationId: string, zone: string, since: string) {
    return this.prisma.$queryRaw<CallCountRow[]>`
        SELECT ((coalesce(c."startedAt",c."queuedAt",c."createdAt") AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date)::text AS day,
          c."agentId" AS agent, a.name, c.language, c.status::text, count(*)::int AS calls,
          count(*) FILTER (WHERE c.status IN ('COMPLETED','TRANSFERRED'))::int AS successful,
          count(*) FILTER (WHERE c.status='TRANSFERRED')::int AS transfers,
          count(*) FILTER (WHERE s.escalated)::int AS escalations, sum(c."durationSec")::float8 AS seconds,
          sum(CASE WHEN c.status <> 'VOICEMAIL' THEN c."durationSec" ELSE 0 END)::float8 AS talk,
          count(*) FILTER (WHERE c.status <> 'VOICEMAIL' AND c."durationSec">0)::int AS answered,
          count(c.sentiment)::int AS rated, sum(CASE c.sentiment WHEN 'POSITIVE' THEN 4.7 WHEN 'NEUTRAL' THEN 3.9 WHEN 'NEGATIVE' THEN 2.3 ELSE 0 END)::float8 AS rating,
          sum(c.cost)::float8 AS cost
        FROM voice_calls c
        LEFT JOIN voice_agents a ON a.id=c."agentId" AND a."organizationId"=c."organizationId"
        LEFT JOIN voice_sessions s ON s."callId"=c.id AND s."organizationId"=c."organizationId"
        WHERE c."organizationId"=${organizationId}::uuid AND c.status NOT IN ('SCHEDULED','RINGING','QUEUED')
          AND coalesce(c."startedAt",c."queuedAt",c."createdAt") >= (${since}::date::timestamp AT TIME ZONE ${zone} AT TIME ZONE 'UTC') ${managedAgentSql(Prisma.sql`c."agentId"`, organizationId)}
        GROUP BY 1,2,3,4,5`;
  }

  /** Provider usage events (previews excluded) since local day `since`, grouped by local day, provider and error code. */
  usageEvents(organizationId: string, zone: string, since: string) {
    return this.prisma.$queryRaw<UsageEventRow[]>`
        SELECT (("periodStart" AT TIME ZONE 'UTC' AT TIME ZONE ${zone})::date)::text AS day,
          p.key::text, p.name, u."errorCode" AS code, sum(requests)::float8 AS requests, sum(characters)::float8 AS characters,
          sum(cost)::float8 AS cost, sum(errors)::float8 AS errors,
          sum(CASE WHEN kind='STT' THEN 0 ELSE "latencyMsAvg"::float8 * (requests-errors) END)::float8 AS latency,
          sum(CASE WHEN kind='STT' THEN 0 ELSE requests-errors END)::float8 AS samples
        FROM voice_analytics u LEFT JOIN voice_providers p ON p.id=u."providerId" AND p."organizationId"=u."organizationId"
        WHERE u."organizationId"=${organizationId}::uuid AND kind <> 'PREVIEW'
          AND "periodStart" >= (${since}::date::timestamp AT TIME ZONE ${zone} AT TIME ZONE 'UTC') ${managedAgentSql(Prisma.sql`u."agentId"`, organizationId)}
        GROUP BY 1,2,3,4`;
  }
}
