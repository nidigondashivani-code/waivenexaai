import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';

export class ListIntegrationsQueryDto {
  @IsOptional() @Trim() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsString() @MaxLength(40)
  category?: string;
}

export class ConnectIntegrationDto {
  @IsOptional() @IsObject()
  fields?: Record<string, unknown>;

  @IsOptional() @Trim() @IsString() @MaxLength(120)
  accountLabel?: string;
}

export class StartOAuthDto {
  @IsOptional() @IsObject()
  fields?: Record<string, unknown>;
}
