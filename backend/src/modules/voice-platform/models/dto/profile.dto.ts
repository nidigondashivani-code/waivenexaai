import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { VoiceListQueryDto } from './list.dto.js';
import type { VoiceSettings } from '../interfaces/voice-provider.interface.js';
import { VOICE_PROVIDER_KEYS } from '../interfaces/voice-provider.interface.js';
import type { PronunciationRule } from '#modules/voice-platform/services/utils/text.js';
import { IsPronunciationRules, IsVoiceSettings } from '#modules/voice-platform/controllers/validators/voice.validators.js';

const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const BCP47 = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export class CreateProfileDto {
  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(80)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @ApiProperty({ description: 'Library voice id, or the provider voice id of a library voice' })
  @IsString() @Matches(VOICE_ID)
  voiceId!: string;

  @ApiProperty({ example: 'en-US' })
  @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language!: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  accent?: string;

  @ApiProperty({ description: 'Complete VoiceSettings (stability, similarity, style, speakerBoost, speed, pitch, volume, pauseMs, emotion)' })
  @IsVoiceSettings()
  settings!: VoiceSettings;

  @ApiPropertyOptional()
  @IsOptional() @IsPronunciationRules()
  pronunciation?: PronunciationRule[];

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class UpdateProfileDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Matches(VOICE_ID)
  voiceId?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(60)
  accent?: string;

  @ApiPropertyOptional({ description: 'Partial VoiceSettings, merged into the stored ones' })
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @ApiPropertyOptional()
  @IsOptional() @IsPronunciationRules()
  pronunciation?: PronunciationRule[];

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class ProfileListQueryDto extends VoiceListQueryDto {
  @ApiPropertyOptional({ enum: VOICE_PROVIDER_KEYS })
  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(20)
  language?: string;
}

export class TestProfileDto {
  @ApiPropertyOptional({ description: 'Sample text (default: the voice preview sentence)' })
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;

  @ApiPropertyOptional({ description: 'Unsaved settings to try' })
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;
}

/** `POST /voice/profiles/test`: hear a profile before saving it (voice + settings, nothing stored). */
export class TestUnsavedProfileDto {
  @ApiProperty({ description: 'Library voice id, or the provider voice id of a library voice' })
  @IsString() @Matches(VOICE_ID)
  voiceId!: string;

  @ApiPropertyOptional({ example: 'en-US' })
  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @ApiPropertyOptional({ description: 'Partial VoiceSettings to try' })
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @ApiPropertyOptional({ description: 'Sample text (default: the voice preview sentence)' })
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;
}
