import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import type { UsageRange } from '#modules/voice-platform/services/voice-usage.service.js';

export class GenerationsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @IsUUID()
  voiceId?: string;

  @IsOptional() @IsIn(['tts', 'stream', 'preview', 'test'])
  kind?: string;

  @IsOptional() @IsIn(['succeeded', 'failed', 'cancelled'])
  status?: string;
}

export class UsageQueryDto {
  @IsOptional() @IsIn(['24h', '7d', '30d', '90d'])
  range?: UsageRange;

  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @IsString()
  providerId?: string;
}
