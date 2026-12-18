import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';

export class ListIntegrationsQueryDto {
  @ApiPropertyOptional({ description: 'Matches name, description and category' })
  @IsOptional() @Trim() @IsString() @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: 'Payments' })
  @IsOptional() @IsString() @MaxLength(40)
  category?: string;
}

export class ConnectIntegrationDto {
  @ApiPropertyOptional({
    description: "Values for the provider's fields (see the catalog). Blank secret fields keep the stored value.",
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { secretKey: 'sk_live_…' },
  })
  @IsOptional() @IsObject()
  fields?: Record<string, unknown>;

  @ApiPropertyOptional({ maxLength: 120, description: 'Label shown in the UI (defaults to what the provider reports)' })
  @IsOptional() @Trim() @IsString() @MaxLength(120)
  accountLabel?: string;
}

export class StartOAuthDto {
  @ApiPropertyOptional({
    description: 'Client details for custom-oauth (authorizeUrl, tokenUrl, clientId, clientSecret, scopes)',
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  @IsOptional() @IsObject()
  fields?: Record<string, unknown>;
}
