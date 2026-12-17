import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { VoiceListQueryDto } from './list.dto.js';
import { VOICE_PROVIDER_KEYS } from '../interfaces/voice-provider.interface.js';
import { ToBool, ToList } from '#modules/voice-platform/controllers/validators/voice.validators.js';

export class LibraryQueryDto extends VoiceListQueryDto {
  @ApiPropertyOptional({ type: [String], enum: VOICE_PROVIDER_KEYS, description: 'Comma separated or repeated' })
  @IsOptional() @ToList() @IsIn(VOICE_PROVIDER_KEYS, { each: true })
  providerKey?: string[];

  @ApiPropertyOptional({ type: [String], description: 'BCP 47 ("en-GB") or language ("en")' })
  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(20, { each: true })
  language?: string[];

  @ApiPropertyOptional({ type: [String], enum: ['male', 'female', 'neutral'] })
  @IsOptional() @ToList() @IsIn(['male', 'female', 'neutral'], { each: true })
  gender?: string[];

  @ApiPropertyOptional({ type: [String], enum: ['young', 'middle_aged', 'old'] })
  @IsOptional() @ToList() @IsIn(['young', 'middle_aged', 'old'], { each: true })
  age?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(60, { each: true })
  accent?: string[];

  @ApiPropertyOptional({ type: [String], enum: ['premade', 'professional', 'cloned', 'generated', 'community'] })
  @IsOptional() @ToList() @IsIn(['premade', 'professional', 'cloned', 'generated', 'community'], { each: true })
  category?: string[];

  @ApiPropertyOptional({ type: [String], enum: ['standard', 'high', 'studio'] })
  @IsOptional() @ToList() @IsIn(['standard', 'high', 'studio'], { each: true })
  quality?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(60, { each: true })
  tag?: string[];

  @ApiPropertyOptional({ description: 'Only my favorites' })
  @IsOptional() @ToBool() @IsBoolean()
  favorite?: boolean;

  @ApiPropertyOptional({ description: 'Only voices available at the provider' })
  @IsOptional() @ToBool() @IsBoolean()
  synced?: boolean;

  @ApiPropertyOptional({ description: 'Re-sync live providers before listing (bypasses the cache)' })
  @IsOptional() @ToBool() @IsBoolean()
  refresh?: boolean;
}

export class VoiceDetailQueryDto {
  @ApiPropertyOptional({ description: 'Re-read the voice from the provider' })
  @IsOptional() @ToBool() @IsBoolean()
  live?: boolean;
}

export class FavoriteDto {
  @IsBoolean()
  favorite!: boolean;
}
