import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Redirect } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { ConnectIntegrationDto, ListIntegrationsQueryDto, StartOAuthDto } from '../models/dto/integration.dto.js';
import { IntegrationsService } from '../services/integrations.service.js';

const actorOf = (u: AuthUser) => ({ id: u.id, email: u.email ?? null });

@ApiTags('integrations')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@ApiResponse({ status: 404, type: ErrorResponseDto, description: 'INTEGRATION_NOT_FOUND' })
@Controller('organizations/:organizationId/integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  @Permissions('integration:read')
  @ApiOperation({ summary: 'Provider catalog with this organization’s connection status' })
  catalog(@OrgId() organizationId: string, @Query() query: ListIntegrationsQueryDto) {
    return this.integrations.catalog(organizationId, query);
  }

  @Get(':provider')
  @Permissions('integration:read')
  @ApiOperation({ summary: 'One provider with its connection (secrets masked)' })
  get(@OrgId() organizationId: string, @Param('provider') provider: string) {
    return this.integrations.get(organizationId, provider);
  }

  @Post(':provider/connect')
  @HttpCode(200)
  @Permissions('integration:manage')
  @ApiOperation({ summary: 'Connect (or update) a credential-based provider; credentials are verified live' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'INTEGRATION_INVALID_FIELDS / INTEGRATION_VERIFICATION_FAILED / INTEGRATION_OAUTH_REQUIRED' })
  connect(
    @OrgId() organizationId: string,
    @CurrentUser() user: AuthUser,
    @Param('provider') provider: string,
    @Body() dto: ConnectIntegrationDto,
  ) {
    return this.integrations.connect(organizationId, actorOf(user), provider, dto);
  }

  @Post(':provider/oauth/start')
  @HttpCode(200)
  @Permissions('integration:manage')
  @ApiOperation({ summary: 'Start the OAuth flow: returns the provider authorization URL to redirect the browser to' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'INTEGRATION_NOT_CONFIGURED / INTEGRATION_OAUTH_NOT_SUPPORTED' })
  startOAuth(
    @OrgId() organizationId: string,
    @CurrentUser() user: AuthUser,
    @Param('provider') provider: string,
    @Body() dto: StartOAuthDto,
  ) {
    return this.integrations.startOAuth(organizationId, actorOf(user), provider, dto);
  }

  @Post(':provider/test')
  @HttpCode(200)
  @Permissions('integration:manage')
  @ApiOperation({ summary: 'Verify the stored credentials with a live call (refreshes OAuth tokens)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'INTEGRATION_NOT_CONNECTED' })
  test(@OrgId() organizationId: string, @Param('provider') provider: string) {
    return this.integrations.test(organizationId, provider);
  }

  @Post(':provider/reconnect')
  @HttpCode(200)
  @Permissions('integration:manage')
  @ApiOperation({ summary: 'Reconnect: OAuth providers return a new authorization URL, others are re-verified' })
  reconnect(@OrgId() organizationId: string, @CurrentUser() user: AuthUser, @Param('provider') provider: string) {
    return this.integrations.reconnect(organizationId, actorOf(user), provider);
  }

  @Delete(':provider')
  @Permissions('integration:manage')
  @ApiOperation({ summary: 'Disconnect: stored credentials and tokens are wiped' })
  disconnect(@OrgId() organizationId: string, @Param('provider') provider: string) {
    return this.integrations.disconnect(organizationId, provider);
  }
}

/**
 * OAuth redirect target registered with each provider: `${API_PUBLIC_URL}/integrations/oauth/<key>/callback`.
 * Public (the browser arrives from the provider); the single-use `state` identifies the organization and user.
 */
@ApiTags('integrations')
@Controller('integrations/oauth')
export class IntegrationsOAuthCallbackController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get(':provider/callback')
  @Public()
  @Redirect()
  @ApiExcludeEndpoint()
  async callback(@Param('provider') provider: string, @Query() query: Record<string, unknown>) {
    return { url: await this.integrations.completeOAuth(provider, query), statusCode: 302 };
  }
}
