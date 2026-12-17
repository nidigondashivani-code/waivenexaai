import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import type { AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { BlockedIpsService } from '../services/blocked-ips.service.js';
import { MemberSessionsService } from '../services/member-sessions.service.js';
import { SecurityScoreService } from '../services/security-score.service.js';
import { SecuritySettingsService } from '../services/security-settings.service.js';
import {
  CreateBlockedIpDto,
  ListMemberSessionsQueryDto,
  LoginHistoryQueryDto,
  RevokeUserSessionsDto,
  UpdateAuthenticationPolicyDto,
  UpdateDomainsDto,
  UpdateIpAllowlistDto,
  UpdateSsoDto,
} from '../models/dto/security.dto.js';

const userOf = (req: Request) => (req.user as AuthUser | undefined) ?? null;

@ApiTags('security')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/security')
export class SecurityController {
  constructor(
    private readonly settings: SecuritySettingsService,
    private readonly blockedIps: BlockedIpsService,
    private readonly memberSessions: MemberSessionsService,
    private readonly scoring: SecurityScoreService,
  ) {}

  @Get('score')
  @Permissions('security:read')
  @ApiOperation({ summary: 'Security score (0–100) with the factor checklist' })
  score(@OrgId() organizationId: string) {
    return this.scoring.score(organizationId);
  }

  @Get('settings')
  @Permissions('security:read')
  @ApiOperation({ summary: 'Every security policy (SSO secret never returned) plus the caller\'s IP' })
  get(@OrgId() organizationId: string) {
    return this.settings.get(organizationId);
  }

  @Patch('authentication')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Require 2FA, password policy, session timeout / limit and allowed sign-in methods' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'MFA_REQUIRED_FOR_REQUESTER' })
  updateAuthentication(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: UpdateAuthenticationPolicyDto) {
    return this.settings.updateAuthentication(organizationId, userOf(req)?.id ?? null, dto);
  }

  @Put('ip-allowlist')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Replace the IP allowlist (empty = no restriction)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'IP_ALLOWLIST_WOULD_LOCK_OUT' })
  updateIpAllowlist(@OrgId() organizationId: string, @Body() dto: UpdateIpAllowlistDto) {
    return this.settings.updateIpAllowlist(organizationId, dto);
  }

  @Put('domains')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Replace the email domains allowed to be invited / join (empty = any)' })
  updateDomains(@OrgId() organizationId: string, @Body() dto: UpdateDomainsDto) {
    return this.settings.updateDomains(organizationId, dto);
  }

  @Put('sso')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Configure OIDC single sign-on (validates the issuer\'s discovery document). SAML is not supported yet.' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'SSO_DISCOVERY_FAILED / SSO_PROTOCOL_NOT_SUPPORTED' })
  updateSso(@OrgId() organizationId: string, @Body() dto: UpdateSsoDto) {
    return this.settings.updateSso(organizationId, dto);
  }

  @Post('sso/test')
  @HttpCode(HttpStatus.OK)
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Re-check the configured issuer\'s discovery document' })
  testSso(@OrgId() organizationId: string) {
    return this.settings.testSso(organizationId);
  }

  @Delete('sso')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Remove the SSO configuration' })
  removeSso(@OrgId() organizationId: string) {
    return this.settings.removeSso(organizationId);
  }

  @Get('blocked-ips')
  @Permissions('security:read')
  @ApiOperation({ summary: 'Blocked IP addresses and ranges' })
  listBlocked(@OrgId() organizationId: string) {
    return this.blockedIps.list(organizationId);
  }

  @Post('blocked-ips')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Block an IP address or CIDR range (optionally until a date)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'IP_ALREADY_BLOCKED / IP_BLOCK_WOULD_LOCK_OUT' })
  block(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: CreateBlockedIpDto) {
    return this.blockedIps.create(organizationId, userOf(req)?.id ?? null, dto);
  }

  @Delete('blocked-ips/:blockedIpId')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Unblock' })
  unblock(@OrgId() organizationId: string, @UuidParam('blockedIpId') id: string) {
    return this.blockedIps.remove(organizationId, id);
  }

  @Get('sessions')
  @Permissions('security:read')
  @ApiOperation({ summary: 'Active sessions and devices of the organization\'s members' })
  sessions(@OrgId() organizationId: string, @Req() req: Request, @Query() q: ListMemberSessionsQueryDto) {
    return this.memberSessions.list(organizationId, q, userOf(req)?.sessionId || null);
  }

  @Delete('sessions/:sessionId')
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Sign out one session of a member (ends it on every organization)' })
  revokeSession(@OrgId() organizationId: string, @Req() req: Request, @UuidParam('sessionId') sessionId: string) {
    return this.memberSessions.revoke(organizationId, sessionId, req.membership!);
  }

  @Post('sessions/revoke-all')
  @HttpCode(HttpStatus.OK)
  @Permissions('security:manage')
  @ApiOperation({ summary: 'Sign a member out of every session (keeps your own current session)' })
  revokeAll(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: RevokeUserSessionsDto) {
    return this.memberSessions.revokeAllForUser(organizationId, dto.userId, req.membership!, userOf(req)?.sessionId || null);
  }

  @Get('login-history')
  @Permissions('security:read')
  @ApiOperation({ summary: 'Successful and failed sign-ins of members' })
  loginHistory(@OrgId() organizationId: string, @Query() q: LoginHistoryQueryDto) {
    return this.memberSessions.loginHistory(organizationId, q);
  }
}
