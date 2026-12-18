import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RequestContext } from '../context/request-context.js';

export interface EventActor {
  type: 'user' | 'api_key' | 'system';
  id: string | null;
  /** Email / key name captured at publish time */
  label: string | null;
}

/** Free-form event payload. Each event type has its own shape, which the catalog and rules read when they build text. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type EventData = Record<string, any>;

export interface DomainEvent<T extends Record<string, unknown> = EventData> {
  /** Unique per event; webhook receivers use it for idempotency. */
  id: string;
  type: string;
  organizationId: string | null;
  occurredAt: string;
  actor: EventActor;
  /** Request metadata captured at publish time (handlers run after the request context is gone). */
  context: { ip: string | null; userAgent: string | null; requestId: string | null };
  data: T;
}

export type DomainEventHandler = (event: DomainEvent) => Promise<void> | void;

export interface PublishOptions {
  /** Override the actor (defaults to the current request's user / API key, else "system"). */
  actor?: EventActor;
  /** Activity-log target */
  target?: { type: string; id: string };
}

/**
 * In-process event bus. Handlers run after the current tick so they never slow down or fail the
 * request that published the event; each handler's errors are logged and isolated.
 *
 * Swap for a broker (Redis Streams, NATS, SQS) by keeping `publish`/`subscribe` and moving delivery
 * to a consumer — callers don't change.
 */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger('DomainEvents');
  private readonly handlers: { name: string; fn: DomainEventHandler }[] = [];

  subscribe(name: string, fn: DomainEventHandler): () => void {
    const entry = { name, fn };
    this.handlers.push(entry);
    return () => {
      const i = this.handlers.indexOf(entry);
      if (i >= 0) this.handlers.splice(i, 1);
    };
  }

  publish<T extends Record<string, unknown>>(
    type: string,
    organizationId: string | null,
    data: T,
    opts: PublishOptions = {},
  ): DomainEvent<T> {
    const ctx = RequestContext.get();
    const actor: EventActor =
      opts.actor ??
      (ctx?.userId
        ? { type: 'user', id: ctx.userId, label: ctx.userEmail ?? null }
        : ctx?.apiKeyId
          ? { type: 'api_key', id: ctx.apiKeyId, label: null }
          : { type: 'system', id: null, label: 'System' });
    const event: DomainEvent<T> = {
      id: randomUUID(),
      type,
      organizationId,
      occurredAt: new Date().toISOString(),
      actor,
      context: { ip: ctx?.ip ?? null, userAgent: ctx?.userAgent ?? null, requestId: ctx?.requestId ?? null },
      data: opts.target ? ({ ...data, __target: opts.target } as T) : data,
    };
    setImmediate(() => void this.dispatch(event));
    return event;
  }

  /** Awaitable dispatch (tests, scripts). */
  async dispatch(event: DomainEvent): Promise<void> {
    await Promise.all(
      this.handlers.map(async ({ name, fn }) => {
        try {
          await fn(event);
        } catch (err) {
          this.logger.error(`Handler "${name}" failed for ${event.type}: ${(err as Error).message}`, (err as Error).stack);
        }
      }),
    );
  }
}
