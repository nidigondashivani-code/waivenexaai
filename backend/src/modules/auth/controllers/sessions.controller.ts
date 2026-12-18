import { Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { SessionService } from '../services/session.service.js';
import { RefreshCookieService } from '../services/refresh-cookie.service.js';
import {
  RevokeOthersResponseDto,
  RevokeSessionResponseDto,
  SessionsResponseDto,
} from '../models/dto/auth-responses.dto.js';

@ApiTags('sessions')
@ApiBearerAuth()
@Controller('auth/sessions')
export class SessionsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly cookie: RefreshCookieService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List my active sessions (current one flagged)' })
  @ApiOkResponse({ type: SessionsResponseDto })
  async list(@CurrentUser() user: AuthUser) {
    return { sessions: await this.sessions.listActive(user.id, user.sessionId) };
  }

  @Post('revoke-others')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all my sessions except the current one' })
  @ApiOkResponse({ type: RevokeOthersResponseDto })
  async revokeOthers(@CurrentUser() user: AuthUser) {
    return { revokedCount: await this.sessions.revokeAll(user.id, 'REVOKE_OTHERS', user.sessionId) };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Revoke one of my sessions' })
  @ApiOkResponse({ type: RevokeSessionResponseDto })
  async revoke(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.sessions.revokeOwn(user.id, id);
    const current = id === user.sessionId;
    if (current) this.cookie.clear(res);
    return { success: true, current };
  }
}
