import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthThrottle } from '#common/controllers/decorators/auth-throttle.decorator.js';
import { CurrentUser, type AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { getRequestMeta } from '#common/controllers/http/request-meta.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { RefreshCookieService } from '#modules/auth/services/refresh-cookie.service.js';
import { AcceptInvitationDto, AcceptInvitationNewAccountDto, InvitationTokenQueryDto } from '../models/dto/users.dto.js';
import { InvitationsService } from '../services/invitations.service.js';

/**
 * Invitee side of invitations (not organization-scoped: the invitee is not a member yet).
 * Errors: INVITATION_INVALID (404), INVITATION_EXPIRED / INVITATION_REVOKED / INVITATION_ACCEPTED (410).
 */
@ApiTags('invitations')
@ApiResponse({ status: 404, type: ErrorResponseDto, description: 'INVITATION_INVALID' })
@ApiResponse({ status: 410, type: ErrorResponseDto, description: 'INVITATION_EXPIRED / INVITATION_REVOKED / INVITATION_ACCEPTED' })
@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly cookie: RefreshCookieService,
  ) {}

  @Public()
  @AuthThrottle()
  @Get('preview')
  @ApiOperation({ summary: 'What an invitation link is for: organization, role, inviter, expiry, whether the account exists' })
  preview(@Query() q: InvitationTokenQueryDto) {
    return this.invitations.preview(q.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Accept as the signed-in user (the invitation must be addressed to their email)' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'INVITATION_EMAIL_MISMATCH' })
  accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptInvitationDto) {
    return this.invitations.accept(user.id, dto.token);
  }

  @Public()
  @AuthThrottle()
  @Post('accept-new')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept by creating the account (name + password). Signs in and sets the refresh cookie.' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'ACCOUNT_EXISTS (sign in and use /invitations/accept)' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'WEAK_PASSWORD' })
  async acceptNew(@Body() dto: AcceptInvitationNewAccountDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { issued, organization } = await this.invitations.acceptWithNewAccount(dto.token, dto.name, dto.password, getRequestMeta(req));
    this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
    return { ...issued.body, organization };
  }
}
