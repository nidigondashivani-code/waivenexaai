import { pathParam, validatedQuery, currentMembership, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CreateWebhookDto, ListDeliveriesQueryDto, ListWebhooksQueryDto, TestWebhookDto, UpdateWebhookDto } from '#app/dto/webhooks/webhook.dto.js';
import { WebhooksService } from '#app/services/webhooks/webhooks.service.js';

export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  /** List webhook endpoints (search, status filter, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListWebhooksQueryDto>(req);
    return reply(res, 200, await this.webhooks.list(organizationId, query));
  };

  /** Event types endpoints can subscribe to, grouped by domain, and the signature scheme */
  events = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, this.webhooks.eventCatalog());
  };

  /** Delivery log across endpoints (filter by endpoint, status, event) */
  deliveries = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListDeliveriesQueryDto>(req);
    return reply(res, 200, await this.webhooks.deliveries(organizationId, query));
  };

  /** One delivery with its request (payload, headers) and response snippet */
  delivery = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'deliveryId');
    return reply(res, 200, await this.webhooks.getDelivery(organizationId, id));
  };

  /** Send the same event again now (same event id) as a new delivery */
  redeliver = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'deliveryId');
    return reply(res, 200, await this.webhooks.redeliver(organizationId, id));
  };

  /** Add an endpoint. The signing secret is returned once in `secret`. */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const dto = validatedBody<CreateWebhookDto>(req);
    return reply(res, 201, await this.webhooks.create(organizationId, membership.userId, dto));
  };

  /** Endpoint details with 30-day delivery statistics */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    return reply(res, 200, await this.webhooks.get(organizationId, id));
  };

  /** Delivery log of one endpoint */
  endpointDeliveries = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    const query = validatedQuery<ListDeliveriesQueryDto>(req);
    return reply(res, 200, await this.webhooks.deliveries(organizationId, Object.assign(query, { webhookId: id })));
  };

  /** Change URL, events, status, retry policy, timeout or headers */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    const dto = validatedBody<UpdateWebhookDto>(req);
    return reply(res, 200, await this.webhooks.update(organizationId, id, dto));
  };

  /** Replace the signing secret (returned once); the old one stops being used immediately */
  rotateSecret = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    return reply(res, 200, await this.webhooks.rotateSecret(organizationId, id));
  };

  /** Send a `webhook.test` event to this endpoint now and return the result */
  test = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    const dto = validatedBody<TestWebhookDto>(req);
    return reply(res, 200, await this.webhooks.test(organizationId, id, dto));
  };

  /** Delete an endpoint and its delivery log */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'webhookId');
    return reply(res, 200, await this.webhooks.remove(organizationId, id));
  };
}
