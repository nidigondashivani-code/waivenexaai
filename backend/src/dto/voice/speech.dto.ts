import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { VoiceSettings } from '#app/interfaces/voice/voice-provider.interface.js';
import { IsVoiceSettings } from '#app/validators/voice/voice.validators.js';

/** Library voice id (uuid) or the provider's voice id. */
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/;

class VoiceSelection {
  @IsOptional() @IsString() @Matches(VOICE_ID, { message: 'voiceId is not a valid voice id' })
  voiceId?: string;

  @IsOptional() @IsUUID()
  profileId?: string;

  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @IsOptional() @IsString() @Matches(/^[a-z0-9_.-]{1,60}$/)
  model?: string;

  @IsOptional() @IsString() @Matches(/^[a-z0-9_]{1,30}$/)
  outputFormat?: string;
}

/** Body of text-to-speech, stream and speech. Give a voice, a profile or an agent. */
export class SpeechDto extends VoiceSelection {
  @IsString() @MinLength(1) @MaxLength(100_000)
  text!: string;
}

export class PreviewDto extends VoiceSelection {
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;
}

/** Agent voice test / speech: the agent supplies the voice. */
export class AgentSpeechDto {
  @IsString() @MinLength(1) @MaxLength(5000)
  text!: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
  language?: string;
}

export class AgentPreviewDto {
  @IsOptional() @ValidateIf((o: AgentPreviewDto) => o.text !== undefined) @IsString() @MaxLength(500)
  text?: string;
}
