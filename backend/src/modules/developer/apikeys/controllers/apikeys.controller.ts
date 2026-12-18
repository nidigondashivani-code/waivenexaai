import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ApiKeysService } from '../services/apikeys.service.js';
import { CreateApiKeyDto, ListApiKeysQueryDto, UpdateApiKeyDto } from '../models/dto/api-key.dto.js';
import { CurrentMembership } from '../services/utils/scopes.js';

const org = (organizationId: string) => ({ organizationId, kind: 'ORGANIZATION' as const });

@ApiTags('api-keys')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/api-keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  @Permissions('apikey:read')
  @ApiOperation({ summary: 'List organization API keys (search, status filter, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListApiKeysQueryDto) {
    return this.keys.list(org(organizationId), query);
  }

  @Get('scopes')
  @Permissions('apikey:read')
  @ApiOperation({ summary: 'Scopes you can grant to a key (your own permissions), grouped by module' })
  scopes(@CurrentMembership() membership: ResolvedMembership) {
    return this.keys.scopes(membership);
  }

  @Post()
  @Permissions('apikey:create')
  @ApiOperation({ summary: 'Create an organization API key. The raw key is returned once in `key`.' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'SCOPE_NOT_GRANTABLE' })
  create(@OrgId() organizationId: string, @CurrentMembership() membership: ResolvedMembership, @Body() dto: CreateApiKeyDto) {
    return this.keys.create(org(organizationId), membership, dto);
  }

  @Get(':apiKeyId')
  @Permissions('apikey:read')
  @ApiOperation({ summary: 'API key details (never includes the secret)' })
  get(@OrgId() organizationId: string, @UuidParam('apiKeyId') id: string) {
    return this.keys.get(org(organizationId), id);
  }

  @Get(':apiKeyId/usage')
  @Permissions('apikey:read')
  @ApiOperation({ summary: 'Daily requests and errors for the last 30 days, plus the most recent requests' })
  usage(@OrgId() organizationId: string, @UuidParam('apiKeyId') id: string) {
    return this.keys.usage(org(organizationId), id);
  }

  @Patch(':apiKeyId')
  @Permissions('apikey:update')
  @ApiOperation({ summary: 'Rename, change scopes or expiry' })
  update(
    @OrgId() organizationId: string,
    @CurrentMembership() membership: ResolvedMembership,
    @UuidParam('apiKeyId') id: string,
    @Body() dto: UpdateApiKeyDto,
  ) {
    return this.keys.update(org(organizationId), membership, id, dto);
  }

  @Post(':apiKeyId/regenerate')
  @HttpCode(200)
  @Permissions('apikey:create')
  @ApiOperation({ summary: 'Issue a new secret with the same settings; the old secret stops working immediately' })
  regenerate(@OrgId() organizationId: string, @CurrentMembership() membership: ResolvedMembership, @UuidParam('apiKeyId') id: string) {
    return this.keys.regenerate(org(organizationId), membership, id);
  }

  @Post(':apiKeyId/revoke')
  @HttpCode(200)
  @Permissions('apikey:delete')
  @ApiOperation({ summary: 'Deactivate a key (kept for its history, rejected from now on)' })
  revoke(@OrgId() organizationId: string, @UuidParam('apiKeyId') id: string) {
    return this.keys.revoke(org(organizationId), id);
  }

  @Delete(':apiKeyId')
  @Permissions('apikey:delete')
  @ApiOperation({ summary: 'Delete a key and its usage history' })
  remove(@OrgId() organizationId: string, @UuidParam('apiKeyId') id: string) {
    return this.keys.remove(org(organizationId), id);
  }
}
