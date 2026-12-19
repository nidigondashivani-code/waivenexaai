import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { VoiceListQueryDto } from './list.dto.js';
import type { VoiceSettings } from '#app/interfaces/voice/voice-provider.interface.js';
import { VOICE_PROVIDER_KEYS } from '#app/interfaces/voice/voice-provider.interface.js';
import type { PronunciationRule } from '#app/utils/voice/text.js';
import { IsPronunciationRules, IsVoiceSettings } from '#app/validators/voice/voice.validators.js';

const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/;
const BCP47 = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export class CreateProfileDto {
  @IsString() @MinLength(1) @MaxLength(80)
  name!: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsString() @Matches(VOICE_ID)
  voiceId!: string;

  @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language!: string;

  @IsOptional() @IsString() @MaxLength(60)
  accent?: string;

  @IsVoiceSettings()
  settings!: VoiceSettings;

  @IsOptional() @IsPronunciationRules()
  pronunciation?: PronunciationRule[];

  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class UpdateProfileDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80)
  name?: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsString() @Matches(VOICE_ID)
  voiceId?: string;

  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @IsOptional() @IsString() @MaxLength(60)
  accent?: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @IsOptional() @IsPronunciationRules()
  pronunciation?: PronunciationRule[];

  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class ProfileListQueryDto extends VoiceListQueryDto {
  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @IsOptional() @IsString() @MaxLength(20)
  language?: string;
}

export class TestProfileDto {
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;
}

/** `POST /voice/profiles/test`: hear a profile before saving it (voice + settings, nothing stored). */
export class TestUnsavedProfileDto {
  @IsString() @Matches(VOICE_ID)
  voiceId!: string;

  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @IsOptional() @IsString() @MaxLength(500)
  text?: string;
}
