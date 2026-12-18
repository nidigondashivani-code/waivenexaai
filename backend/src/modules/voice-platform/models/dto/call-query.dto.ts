import { Transform } from 'class-transformer';
import { IsIn, IsDateString, IsEnum, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { VoiceCallDirection, VoiceCallStatus, VoiceSessionStatus, VoiceSentiment } from '#prisma/generated/prisma/enums.js';

const codes = () => Transform(({ value }) => (Array.isArray(value) ? value : [value])
  .flatMap(item => String(item).split(',')).map(item => item.trim().toUpperCase()));

export class HistoryQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  from?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true })
  to?: string;
}

export class ConversationQueryDto extends HistoryQueryDto {
  @IsOptional() @codes() @IsEnum(VoiceSessionStatus, { each: true })
  status?: VoiceSessionStatus[];

  @IsOptional() @codes() @IsEnum(VoiceSentiment, { each: true })
  sentiment?: VoiceSentiment[];

  @IsOptional() @IsIn(['true','false'])
  escalated?: string;

  @IsOptional() @IsIn(['phone','website','whatsapp','crm','slack','teams','api'])
  channel?: string;
}

export class CallQueryDto extends HistoryQueryDto {
  @IsOptional() @codes() @IsEnum(VoiceCallStatus, { each: true })
  status?: VoiceCallStatus[];

  @IsOptional() @codes() @IsEnum(VoiceCallDirection, { each: true })
  direction?: VoiceCallDirection[];

  @IsOptional() @codes() @IsEnum(VoiceSentiment, { each: true })
  sentiment?: VoiceSentiment[];
}
