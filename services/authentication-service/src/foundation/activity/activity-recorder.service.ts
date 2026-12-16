import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { RequestContext } from '../../common/context/request-context.js';
import { DomainEventsService, type DomainEvent, type EventData } from '../../common/events/domain-events.service.js';
import { getEventDefinition, type ActivityCategoryName } from '../../common/events/event-catalog.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface ActivityInput {
  organizationId: string | null;
  category: ActivityCategoryName;
  action: string;
  description: string;
  actorUserId?: string | null;
  actorApiKeyId?: string | null;
  actorLabel?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Writes the activity timeline. Every domain event becomes an entry automatically (description from
 * the event catalog); `record()` is available for entries that are not domain events (e.g. API calls).
 */
@Injectable()
export class ActivityRecorder implements OnModuleInit {
  private readonly logger = new Logger('Activity');

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEventsService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('activity-log', (event) => this.fromEvent(event));
  }

  async fromEvent(event: DomainEvent): Promise<void> {
    const def = getEventDefinition(event.type);
    const { __target, ...data } = event.data as EventData & { __target?: { type: string; id: string } };
    await this.record({
      organizationId: event.organizationId,
      category: def?.category ?? 'SYSTEM',
      action: event.type,
      description: def ? def.describe(data) : event.type,
      actorUserId: event.actor.type === 'user' ? event.actor.id : null,
      actorApiKeyId: event.actor.type === 'api_key' ? event.actor.id : null,
      actorLabel: event.actor.label,
      targetType: __target?.type ?? null,
      targetId: __target?.id ?? null,
      metadata: data,
      ip: event.context.ip,
      userAgent: event.context.userAgent,
    });
  }

  async record(input: ActivityInput): Promise<void> {
    const ctx = RequestContext.get();
    try {
      await this.prisma.activityLog.create({
        data: {
          organizationId: input.organizationId,
          category: input.category,
          action: input.action,
          description: input.description.slice(0, 500),
          actorUserId: input.actorUserId ?? null,
          actorApiKeyId: input.actorApiKeyId ?? null,
          actorLabel: input.actorLabel ?? null,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          metadata: (input.metadata ?? undefined) as never,
          ip: input.ip ?? ctx?.ip ?? null,
          userAgent: input.userAgent ?? ctx?.userAgent ?? null,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to write activity ${input.action}: ${(err as Error).message}`);
    }
  }
}
