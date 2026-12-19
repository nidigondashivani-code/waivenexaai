import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { VOICE_PROVIDER_KEYS, type VoiceProviderKey } from '#app/interfaces/voice/voice-provider.interface.js';

export class RegisterProviderDto {
  @IsIn(VOICE_PROVIDER_KEYS)
  key!: VoiceProviderKey;

  @IsOptional() @IsString() @MinLength(20) @MaxLength(200) @Matches(/^\S+$/, { message: "API keys can't contain spaces" })
  apiKey?: string;

  @IsOptional() @IsString() @MaxLength(200)
  baseUrl?: string;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40)
  region?: string | null;

  @IsOptional() @IsString() @MaxLength(60)
  model?: string;
}

export class UpdateProviderDto {
  @IsOptional() @IsString() @MaxLength(200)
  baseUrl?: string;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40)
  region?: string | null;

  @IsOptional() @IsString() @MaxLength(60)
  model?: string;

  @IsOptional() @IsString() @MaxLength(60)
  streamingModel?: string;

  @IsOptional() @IsString() @MaxLength(60)
  sttModel?: string;

  @IsOptional() @IsString() @MaxLength(30)
  outputFormat?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1000) @Max(120_000)
  timeoutMs?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1000)
  costPer1kChars?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1000)
  costPerSttMinute?: number;
}

export class ProviderApiKeyDto {
  @IsString() @MinLength(20, { message: "That doesn't look like an API key (expected 20–200 characters)." }) @MaxLength(200)
  @Matches(/^\S+$/, { message: "API keys can't contain spaces." })
  apiKey!: string;
}

export class TestProviderDto {
  @IsOptional() @IsString() @MaxLength(64)
  provider?: string;

  @IsOptional() @IsString() @MinLength(20) @MaxLength(200) @Matches(/^\S+$/)
  apiKey?: string;
}

export class ProviderStatusQueryDto {
  @IsOptional() @IsIn(['true', 'false', '1', '0'])
  live?: string;
}
