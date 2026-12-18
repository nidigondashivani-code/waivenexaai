import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { VoiceSettings } from '../interfaces/voice-provider.interface.js';
import { IsVoiceSettings } from '#modules/voice-platform/controllers/validators/voice.validators.js';

/** Library voice id (uuid) or the provider's voice id. */
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/;

class VoiceSelection {
  @ApiPropertyOptional({ description: 'Library voice id, or the provider voice id (e.g. an ElevenLabs voice_id)' })
  @IsOptional() @IsString() @Matches(VOICE_ID, { message: 'voiceId is not a valid voice id' })
  voiceId?: string;

  @ApiPropertyOptional({ description: 'Voice profile: its voice, settings and pronunciation rules (explicit settings still win)' })
  @IsOptional() @IsUUID()
  profileId?: string;

  @ApiPropertyOptional({ description: 'Voice agent: its voice profile is used, and usage is attributed to it' })
  @IsOptional() @IsUUID()
  agentId?: string;

  @ApiPropertyOptional({ description: 'Partial VoiceSettings: stability, similarity, style, speakerBoost, speed …' })
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @ApiPropertyOptional({ example: 'en-US' })
  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @ApiPropertyOptional({ description: "Model id; defaults to the provider's configured model" })
  @IsOptional() @IsString() @Matches(/^[a-z0-9_.-]{1,60}$/)
  model?: string;

  @ApiPropertyOptional({ example: 'mp3_44100_128' })
  @IsOptional() @IsString() @Matches(/^[a-z0-9_]{1,30}$/)
  outputFormat?: string;
}

/** Body of text-to-speech, stream and speech. Give a voice, a profile or an agent. */
export class SpeechDto extends VoiceSelection {
  @ApiProperty({ description: 'Text to speak (long text is split into provider-sized chunks; limit VOICE_TTS_MAX_CHARS)' })
  @IsString() @MinLength(1) @MaxLength(100_000)
  text!: string;
}

export class PreviewDto extends VoiceSelection {
  @ApiPropertyOptional({ description: "Custom sample text; omitted = the provider's hosted sample (no characters used)" })
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;
}

/** Agent voice test / speech: the agent supplies the voice. */
export class AgentSpeechDto {
  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(5000)
  text!: string;

  @ApiPropertyOptional()
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
  language?: string;
}

export class AgentPreviewDto {
  @ApiPropertyOptional()
  @IsOptional() @ValidateIf((o: AgentPreviewDto) => o.text !== undefined) @IsString() @MaxLength(500)
  text?: string;
}
