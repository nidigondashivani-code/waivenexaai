import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

export const WEBHOOK_STATUSES = ['ACTIVE', 'PAUSED', 'DISABLED'] as const;
export const WEBHOOK_BACKOFFS = ['FIXED', 'LINEAR', 'EXPONENTIAL'] as const;
export const DELIVERY_STATUSES = ['PENDING', 'RETRYING', 'SUCCEEDED', 'FAILED'] as const;

export class CreateWebhookDto {
  @ApiProperty({ example: 'https://example.com/webhooks/waivenexa', maxLength: 2000 })
  @Trim() @IsString() @MaxLength(2000)
  url!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiProperty({ type: [String], example: ['user.invited', 'user.removed'], description: 'Event types, or ["*"] for every event' })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true })
  events!: string[];

  @ApiPropertyOptional({ enum: WEBHOOK_STATUSES, default: 'ACTIVE' })
  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @ApiPropertyOptional({ minimum: 1, maximum: 20, default: 6, description: 'Attempts per event, including the first' })
  @IsOptional() @IsInt() @Min(1) @Max(20)
  maxAttempts?: number;

  @ApiPropertyOptional({ enum: WEBHOOK_BACKOFFS, default: 'EXPONENTIAL' })
  @IsOptional() @IsIn(WEBHOOK_BACKOFFS)
  backoff?: (typeof WEBHOOK_BACKOFFS)[number];

  @ApiPropertyOptional({ minimum: 5, maximum: 3600, default: 30 })
  @IsOptional() @IsInt() @Min(5) @Max(3600)
  backoffBaseSeconds?: number;

  @ApiPropertyOptional({ minimum: 1000, maximum: 30000, default: 10000 })
  @IsOptional() @IsInt() @Min(1000) @Max(30000)
  timeoutMs?: number;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' }, example: { 'X-Team': 'growth' }, description: 'Extra request headers (not secret; max 20)' })
  @IsOptional() @IsObject()
  headers?: Record<string, string>;
}

export class UpdateWebhookDto {
  @ApiPropertyOptional({ maxLength: 2000 })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @MaxLength(2000)
  url?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true })
  events?: string[];

  @ApiPropertyOptional({ enum: WEBHOOK_STATUSES })
  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @IsOptional() @IsInt() @Min(1) @Max(20)
  maxAttempts?: number;

  @ApiPropertyOptional({ enum: WEBHOOK_BACKOFFS })
  @IsOptional() @IsIn(WEBHOOK_BACKOFFS)
  backoff?: (typeof WEBHOOK_BACKOFFS)[number];

  @ApiPropertyOptional({ minimum: 5, maximum: 3600 })
  @IsOptional() @IsInt() @Min(5) @Max(3600)
  backoffBaseSeconds?: number;

  @ApiPropertyOptional({ minimum: 1000, maximum: 30000 })
  @IsOptional() @IsInt() @Min(1000) @Max(30000)
  timeoutMs?: number;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional() @IsObject()
  headers?: Record<string, string>;
}

export const WEBHOOK_SORT = ['url', 'createdAt', 'lastDeliveryAt'] as const;

export class ListWebhooksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: WEBHOOK_STATUSES })
  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @ApiPropertyOptional({ enum: WEBHOOK_SORT, default: 'createdAt' })
  @IsOptional() @IsIn(WEBHOOK_SORT)
  declare sort?: (typeof WEBHOOK_SORT)[number];
}

export class ListDeliveriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DELIVERY_STATUSES })
  @IsOptional() @IsIn(DELIVERY_STATUSES)
  status?: (typeof DELIVERY_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Event type, e.g. user.invited' })
  @IsOptional() @IsString() @MaxLength(100)
  event?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  webhookId?: string;
}

export class TestWebhookDto {
  @ApiPropertyOptional({ description: 'Optional custom data merged into the test payload', type: 'object', additionalProperties: true })
  @IsOptional() @IsObject()
  data?: Record<string, unknown>;
}
