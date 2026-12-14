import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { VOICE_PROVIDER_KEYS, type VoiceProviderKey } from '../interfaces/voice-provider.interface.js';

export class RegisterProviderDto {
  @ApiProperty({ enum: VOICE_PROVIDER_KEYS })
  @IsIn(VOICE_PROVIDER_KEYS)
  key!: VoiceProviderKey;

  @ApiPropertyOptional({ description: 'Stored encrypted; never returned' })
  @IsOptional() @IsString() @MinLength(20) @MaxLength(200) @Matches(/^\S+$/, { message: "API keys can't contain spaces" })
  apiKey?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(200)
  baseUrl?: string;

  @ApiPropertyOptional()
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40)
  region?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  model?: string;
}

export class UpdateProviderDto {
  @ApiPropertyOptional({ description: 'https host of the provider API (empty = default)' })
  @IsOptional() @IsString() @MaxLength(200)
  baseUrl?: string;

  @ApiPropertyOptional()
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40)
  region?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  model?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  streamingModel?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  sttModel?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(30)
  outputFormat?: string;

  @ApiPropertyOptional({ minimum: 1000, maximum: 120000 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1000) @Max(120_000)
  timeoutMs?: number;

  @ApiPropertyOptional()
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1000)
  costPer1kChars?: number;

  @ApiPropertyOptional()
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1000)
  costPerSttMinute?: number;
}

export class ProviderApiKeyDto {
  @ApiProperty({ description: 'Stored AES-256-GCM encrypted; responses carry the last 4 characters only' })
  @IsString() @MinLength(20, { message: "That doesn't look like an API key (expected 20–200 characters)." }) @MaxLength(200)
  @Matches(/^\S+$/, { message: "API keys can't contain spaces." })
  apiKey!: string;
}

export class TestProviderDto {
  @ApiPropertyOptional({ description: 'Provider id or key; default provider when omitted' })
  @IsOptional() @IsString() @MaxLength(64)
  provider?: string;

  @ApiPropertyOptional({ description: 'Test this key instead of the stored one (it is not saved)' })
  @IsOptional() @IsString() @MinLength(20) @MaxLength(200) @Matches(/^\S+$/)
  apiKey?: string;
}

export class ProviderStatusQueryDto {
  @ApiPropertyOptional({ description: 'Run live health checks instead of returning the last known state' })
  @IsOptional() @IsIn(['true', 'false', '1', '0'])
  live?: string;
}
