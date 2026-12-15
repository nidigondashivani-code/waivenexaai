import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { OrgId } from '../../foundation/shared/org-param.js';
import { FavoriteDto, LibraryQueryDto, VoiceDetailQueryDto } from '../dto/library.dto.js';
import { toVoiceHttpException } from '../exceptions/voice-http.exception.js';
import { VoiceLibraryService } from '../services/voice-library.service.js';
import { VoiceProviderManager } from '../services/voice-provider-manager.service.js';
import { callerOf } from './http.js';

@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice/library')
export class VoiceLibraryController {
  constructor(
    private readonly library: VoiceLibraryService,
    private readonly manager: VoiceProviderManager,
  ) {}

  @Get(['', 'search'])
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Voice library (also at /library/search): search, filters (provider, language, gender, age, accent, category, quality, tag, favorite), pagination; ?refresh=true re-syncs' })
  async list(@OrgId() organizationId: string, @Query() q: LibraryQueryDto) {
    try {
      return await this.library.list(organizationId, callerOf(organizationId).userId, q);
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  }

  @Get('facets')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Filter values present in the library' })
  facets(@OrgId() organizationId: string) {
    return this.library.facets(organizationId);
  }

  @Post('refresh')
  @HttpCode(200)
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Re-sync every live provider (bypasses the cache)' })
  async refresh(@OrgId() organizationId: string) {
    const results = [];
    for (const row of await this.manager.ensureProviders(organizationId)) {
      if (!this.manager.isLive(row) || !row.capabilities.includes('voice_library')) continue;
      try {
        results.push({ providerId: row.id, provider: row.name, ok: true, ...(await this.library.sync(row, { fresh: true })) });
      } catch (e) {
        results.push({ providerId: row.id, provider: row.name, ok: false, error: toVoiceHttpException(e).message });
      }
    }
    return { items: results };
  }

  @Get(':voiceId')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'One voice by library id or provider voice id (?live=true re-reads it from the provider)' })
  async get(@OrgId() organizationId: string, @Param('voiceId') voiceId: string, @Query() q: VoiceDetailQueryDto) {
    try {
      return await this.library.get(organizationId, callerOf(organizationId).userId, voiceId, !!q.live);
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  }

  @Post(':voiceId/favorite')
  @HttpCode(200)
  @Permissions('voice:read')
  favorite(@OrgId() organizationId: string, @CurrentUser() user: AuthUser, @Param('voiceId') voiceId: string, @Body() dto: FavoriteDto) {
    return this.library.favorite(organizationId, user.id, voiceId, dto.favorite);
  }
}
