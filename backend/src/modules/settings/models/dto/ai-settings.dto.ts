import { ApiPropertyOptional } from '@nestjs/swagger';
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
import { Trim } from '#common/controllers/http/transforms.js';
import { IsLanguageTag } from '#common/services/locale/locale.validators.js';
import { AI_LIMITS, AI_MODEL_IDS, AI_TONES } from '../constants/ai-defaults.js';

const trimEach = () =>
  Transform(({ value }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value,
  );

export class UpdateAiSettingsDto {
  @ApiPropertyOptional({ enum: AI_MODEL_IDS })
  @IsOptional() @IsIn(AI_MODEL_IDS)
  aiDefaultModel?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1, example: 0.4 })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(AI_LIMITS.temperature.min) @Max(AI_LIMITS.temperature.max)
  aiTemperature?: number;

  @ApiPropertyOptional({ minimum: AI_LIMITS.maxOutputTokens.min, maximum: AI_LIMITS.maxOutputTokens.max })
  @IsOptional() @IsInt() @Min(AI_LIMITS.maxOutputTokens.min) @Max(AI_LIMITS.maxOutputTokens.max)
  aiMaxOutputTokens?: number;

  @ApiPropertyOptional({ example: 'en', description: 'BCP 47 language agents reply in when the caller\'s language is unknown' })
  @IsOptional() @IsString() @IsLanguageTag()
  aiResponseLanguage?: string;

  @ApiPropertyOptional({ enum: AI_TONES })
  @IsOptional() @IsIn(AI_TONES)
  aiTone?: string;

  @ApiPropertyOptional({ minimum: AI_LIMITS.dataRetentionDays.min, maximum: AI_LIMITS.dataRetentionDays.max })
  @IsOptional() @IsInt() @Min(AI_LIMITS.dataRetentionDays.min) @Max(AI_LIMITS.dataRetentionDays.max)
  aiDataRetentionDays?: number;

  @ApiPropertyOptional({ description: 'Mask personal data (emails, phone numbers, card numbers) before it reaches a model' })
  @IsOptional() @IsBoolean()
  aiPiiRedaction?: boolean;

  @ApiPropertyOptional({ maxLength: AI_LIMITS.systemPromptMaxLength })
  @IsOptional() @IsString() @MaxLength(AI_LIMITS.systemPromptMaxLength)
  defaultSystemPrompt?: string;

  @ApiPropertyOptional({ type: [String], example: ['Never quote prices'] })
  @IsOptional() @trimEach() @IsArray() @ArrayMaxSize(AI_LIMITS.guardrailsMax) @ArrayUnique()
  @IsString({ each: true }) @Length(1, AI_LIMITS.guardrailMaxLength, { each: true })
  promptGuardrails?: string[];

  @ApiPropertyOptional({ maxLength: AI_LIMITS.handoffMessageMaxLength })
  @IsOptional() @Trim() @IsString() @Length(1, AI_LIMITS.handoffMessageMaxLength)
  handoffMessage?: string;
}
