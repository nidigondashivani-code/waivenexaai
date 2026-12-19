import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { IsLanguageTag } from '#app/validators/common/locale.validators.js';
import { AI_LIMITS, AI_MODEL_IDS, AI_TONES } from '#app/constants/settings/ai-defaults.js';

const trimEach = () =>
  Transform(({ value }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value,
  );

export class UpdateAiSettingsDto {
  @IsOptional() @IsIn(AI_MODEL_IDS)
  aiDefaultModel?: string;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(AI_LIMITS.temperature.min) @Max(AI_LIMITS.temperature.max)
  aiTemperature?: number;

  @IsOptional() @IsInt() @Min(AI_LIMITS.maxOutputTokens.min) @Max(AI_LIMITS.maxOutputTokens.max)
  aiMaxOutputTokens?: number;

  @IsOptional() @IsString() @IsLanguageTag()
  aiResponseLanguage?: string;

  @IsOptional() @IsIn(AI_TONES)
  aiTone?: string;

  @IsOptional() @IsInt() @Min(AI_LIMITS.dataRetentionDays.min) @Max(AI_LIMITS.dataRetentionDays.max)
  aiDataRetentionDays?: number;

  @IsOptional() @IsBoolean()
  aiPiiRedaction?: boolean;

  @IsOptional() @IsString() @MaxLength(AI_LIMITS.systemPromptMaxLength)
  defaultSystemPrompt?: string;

  @IsOptional() @trimEach() @IsArray() @ArrayMaxSize(AI_LIMITS.guardrailsMax) @ArrayUnique()
  @IsString({ each: true }) @Length(1, AI_LIMITS.guardrailMaxLength, { each: true })
  promptGuardrails?: string[];

  @IsOptional() @Trim() @IsString() @Length(1, AI_LIMITS.handoffMessageMaxLength)
  handoffMessage?: string;
}
