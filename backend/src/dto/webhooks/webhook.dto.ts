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
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export const WEBHOOK_STATUSES = ['ACTIVE', 'PAUSED', 'DISABLED'] as const;
export const WEBHOOK_BACKOFFS = ['FIXED', 'LINEAR', 'EXPONENTIAL'] as const;
export const DELIVERY_STATUSES = ['PENDING', 'RETRYING', 'SUCCEEDED', 'FAILED'] as const;

export class CreateWebhookDto {
  @Trim() @IsString() @MaxLength(2000)
  url!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true })
  events!: string[];

  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @IsOptional() @IsInt() @Min(1) @Max(20)
  maxAttempts?: number;

  @IsOptional() @IsIn(WEBHOOK_BACKOFFS)
  backoff?: (typeof WEBHOOK_BACKOFFS)[number];

  @IsOptional() @IsInt() @Min(5) @Max(3600)
  backoffBaseSeconds?: number;

  @IsOptional() @IsInt() @Min(1000) @Max(30000)
  timeoutMs?: number;

  @IsOptional() @IsObject()
  headers?: Record<string, string>;
}

export class UpdateWebhookDto {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @MaxLength(2000)
  url?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true })
  events?: string[];

  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @IsOptional() @IsInt() @Min(1) @Max(20)
  maxAttempts?: number;

  @IsOptional() @IsIn(WEBHOOK_BACKOFFS)
  backoff?: (typeof WEBHOOK_BACKOFFS)[number];

  @IsOptional() @IsInt() @Min(5) @Max(3600)
  backoffBaseSeconds?: number;

  @IsOptional() @IsInt() @Min(1000) @Max(30000)
  timeoutMs?: number;

  @IsOptional() @IsObject()
  headers?: Record<string, string>;
}

export const WEBHOOK_SORT = ['url', 'createdAt', 'lastDeliveryAt'] as const;

export class ListWebhooksQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(WEBHOOK_STATUSES)
  status?: (typeof WEBHOOK_STATUSES)[number];

  @IsOptional() @IsIn(WEBHOOK_SORT)
  declare sort?: (typeof WEBHOOK_SORT)[number];
}

export class ListDeliveriesQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(DELIVERY_STATUSES)
  status?: (typeof DELIVERY_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(100)
  event?: string;

  @IsOptional() @IsUUID()
  webhookId?: string;
}

export class TestWebhookDto {
  @IsOptional() @IsObject()
  data?: Record<string, unknown>;
}
