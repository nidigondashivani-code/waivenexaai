import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { CurrentMembership } from '#modules/developer/apikeys/services/utils/scopes.js';
import { CreateWebhookDto, ListDeliveriesQueryDto, ListWebhooksQueryDto, TestWebhookDto, UpdateWebhookDto } from '../models/dto/webhook.dto.js';
import { WebhooksService } from '../services/webhooks.service.js';

@ApiTags('webhooks')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Get()
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'List webhook endpoints (search, status filter, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListWebhooksQueryDto) {
    return this.webhooks.list(organizationId, query);
  }

  @Get('events')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Event types endpoints can subscribe to, grouped by domain, and the signature scheme' })
  events() {
    return this.webhooks.eventCatalog();
  }

  @Get('deliveries')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Delivery log across endpoints (filter by endpoint, status, event)' })
  deliveries(@OrgId() organizationId: string, @Query() query: ListDeliveriesQueryDto) {
    return this.webhooks.deliveries(organizationId, query);
  }

  @Get('deliveries/:deliveryId')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'One delivery with its request (payload, headers) and response snippet' })
  delivery(@OrgId() organizationId: string, @UuidParam('deliveryId') id: string) {
    return this.webhooks.getDelivery(organizationId, id);
  }

  @Post('deliveries/:deliveryId/redeliver')
  @HttpCode(200)
  @Permissions('webhook:update')
  @ApiOperation({ summary: 'Send the same event again now (same event id) as a new delivery' })
  redeliver(@OrgId() organizationId: string, @UuidParam('deliveryId') id: string) {
    return this.webhooks.redeliver(organizationId, id);
  }

  @Post()
  @Permissions('webhook:create')
  @ApiOperation({ summary: 'Add an endpoint. The signing secret is returned once in `secret`.' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'WEBHOOK_URL_INVALID / WEBHOOK_URL_FORBIDDEN / WEBHOOK_EVENT_UNKNOWN' })
  create(@OrgId() organizationId: string, @CurrentMembership() membership: ResolvedMembership, @Body() dto: CreateWebhookDto) {
    return this.webhooks.create(organizationId, membership.userId, dto);
  }

  @Get(':webhookId')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Endpoint details with 30-day delivery statistics' })
  get(@OrgId() organizationId: string, @UuidParam('webhookId') id: string) {
    return this.webhooks.get(organizationId, id);
  }

  @Get(':webhookId/deliveries')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Delivery log of one endpoint' })
  endpointDeliveries(@OrgId() organizationId: string, @UuidParam('webhookId') id: string, @Query() query: ListDeliveriesQueryDto) {
    return this.webhooks.deliveries(organizationId, Object.assign(query, { webhookId: id }));
  }

  @Patch(':webhookId')
  @Permissions('webhook:update')
  @ApiOperation({ summary: 'Change URL, events, status, retry policy, timeout or headers' })
  update(@OrgId() organizationId: string, @UuidParam('webhookId') id: string, @Body() dto: UpdateWebhookDto) {
    return this.webhooks.update(organizationId, id, dto);
  }

  @Post(':webhookId/rotate-secret')
  @HttpCode(200)
  @Permissions('webhook:update')
  @ApiOperation({ summary: 'Replace the signing secret (returned once); the old one stops being used immediately' })
  rotateSecret(@OrgId() organizationId: string, @UuidParam('webhookId') id: string) {
    return this.webhooks.rotateSecret(organizationId, id);
  }

  @Post(':webhookId/test')
  @HttpCode(200)
  @Permissions('webhook:update')
  @ApiOperation({ summary: 'Send a `webhook.test` event to this endpoint now and return the result' })
  test(@OrgId() organizationId: string, @UuidParam('webhookId') id: string, @Body() dto: TestWebhookDto) {
    return this.webhooks.test(organizationId, id, dto);
  }

  @Delete(':webhookId')
  @Permissions('webhook:delete')
  @ApiOperation({ summary: 'Delete an endpoint and its delivery log' })
  remove(@OrgId() organizationId: string, @UuidParam('webhookId') id: string) {
    return this.webhooks.remove(organizationId, id);
  }
}
