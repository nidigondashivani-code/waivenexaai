import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '#common/controllers/decorators/current-user.decorator.js';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ApiKeysService } from '../apikeys/services/apikeys.service.js';
import { ListApiKeysQueryDto } from '../apikeys/models/dto/api-key.dto.js';
import { CurrentMembership } from '../apikeys/services/utils/scopes.js';
import { DeveloperService } from '../services/developer.service.js';
import { CreateOAuthAppDto, CreatePersonalTokenDto, ListApiLogsQueryDto, UpdateOAuthAppDto } from '../models/dto/developer.dto.js';

const personal = (organizationId: string, userId: string) => ({ organizationId, kind: 'PERSONAL' as const, userId });

@ApiTags('developer')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/developer')
export class DeveloperController {
  constructor(
    private readonly developer: DeveloperService,
    private readonly keys: ApiKeysService,
  ) {}

  @Get('overview')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Base URLs, docs links, authentication headers and developer counters' })
  overview(@OrgId() organizationId: string, @CurrentMembership() membership: ResolvedMembership) {
    return this.developer.overview(organizationId, membership.userId);
  }

  @Get('logs')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'API requests made with keys and tokens (filter by method, status class, key, path, time)' })
  logs(@OrgId() organizationId: string, @Query() query: ListApiLogsQueryDto) {
    return this.developer.logs(organizationId, query);
  }

  // ── Personal access tokens (always the caller's own) ───────────────────────

  @Get('tokens')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Your personal access tokens in this organization' })
  tokens(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @Query() query: ListApiKeysQueryDto) {
    return this.keys.list(personal(organizationId, userId), query);
  }

  @Get('tokens/scopes')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Scopes you can put on a token (your own permissions), grouped by module' })
  tokenScopes(@CurrentMembership() membership: ResolvedMembership) {
    return this.keys.scopes(membership);
  }

  @Post('tokens')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Create a personal access token. It acts as you, capped by its scopes; returned once in `key`.' })
  createToken(
    @OrgId() organizationId: string,
    @CurrentUser('id') userId: string,
    @CurrentMembership() membership: ResolvedMembership,
    @Body() dto: CreatePersonalTokenDto,
  ) {
    return this.keys.create(personal(organizationId, userId), membership, dto);
  }

  @Post('tokens/:tokenId/revoke')
  @HttpCode(200)
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Revoke one of your tokens (rejected from now on)' })
  revokeToken(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @UuidParam('tokenId') id: string) {
    return this.keys.revoke(personal(organizationId, userId), id);
  }

  @Delete('tokens/:tokenId')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Delete one of your tokens' })
  deleteToken(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @UuidParam('tokenId') id: string) {
    return this.keys.remove(personal(organizationId, userId), id);
  }

  // ── OAuth apps ──────────────────────────────────────────────────────────────

  @Get('oauth-apps')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'OAuth apps registered by the organization' })
  oauthApps(@OrgId() organizationId: string) {
    return this.developer.listOAuthApps(organizationId);
  }

  @Post('oauth-apps')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Register an OAuth app. The client secret is returned once in `clientSecret`.' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'REDIRECT_URI_INVALID / SCOPE_UNKNOWN' })
  createOAuthApp(@OrgId() organizationId: string, @CurrentMembership() membership: ResolvedMembership, @Body() dto: CreateOAuthAppDto) {
    return this.developer.createOAuthApp(organizationId, membership, dto);
  }

  @Get('oauth-apps/:appId')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'OAuth app details (never includes the secret)' })
  oauthApp(@OrgId() organizationId: string, @UuidParam('appId') id: string) {
    return this.developer.getOAuthApp(organizationId, id);
  }

  @Patch('oauth-apps/:appId')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Change name, description, homepage, redirect URIs or scopes' })
  updateOAuthApp(
    @OrgId() organizationId: string,
    @CurrentMembership() membership: ResolvedMembership,
    @UuidParam('appId') id: string,
    @Body() dto: UpdateOAuthAppDto,
  ) {
    return this.developer.updateOAuthApp(organizationId, membership, id, dto);
  }

  @Post('oauth-apps/:appId/rotate-secret')
  @HttpCode(200)
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Issue a new client secret (returned once); the old one stops working' })
  rotateOAuthSecret(@OrgId() organizationId: string, @UuidParam('appId') id: string) {
    return this.developer.rotateOAuthSecret(organizationId, id);
  }

  @Delete('oauth-apps/:appId')
  @Permissions('developer:access')
  @ApiOperation({ summary: 'Delete an OAuth app' })
  deleteOAuthApp(@OrgId() organizationId: string, @UuidParam('appId') id: string) {
    return this.developer.deleteOAuthApp(organizationId, id);
  }
}
