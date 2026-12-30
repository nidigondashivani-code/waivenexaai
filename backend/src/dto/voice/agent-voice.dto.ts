import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { VOICE_PROVIDER_KEYS, type VoiceSettings } from '#app/interfaces/voice/voice-provider.interface.js';
import { IsVoiceSettings, SETTING_RANGES, ToList } from '#app/validators/voice/voice.validators.js';
import { VoiceListQueryDto } from './list.dto.js';

/**
 * Voice configuration of an agent. Either link an existing profile (`profileId`), or pick a voice
 * (`voiceId`, optionally with `providerKey`, settings and language): the agent then gets its own
 * profile, created or updated in place. `profileId: null` removes the agent's voice.
 */
export class AgentVoiceConfigDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  profileId?: string | null;

  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,100}$/)
  voiceId?: string;

  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
  language?: string;
}

export class AgentVoiceTestDto {
  @IsOptional() @IsString() @MaxLength(1000)
  text?: string;
}

export const VOICE_AGENT_STATUSES = ['DRAFT', 'TESTING', 'PUBLISHED', 'PAUSED', 'ARCHIVED'] as const;

/** `GET /voice/agents`: the agents an organization can give a voice to. */
export class AgentListQueryDto extends VoiceListQueryDto {
  @IsOptional() @ToList() @IsIn(VOICE_AGENT_STATUSES, { each: true })
  status?: (typeof VOICE_AGENT_STATUSES)[number][];

  @IsOptional() @IsString() @MaxLength(40)
  template?: string;

  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  voiceProfileId?: string;
}

const BCP47 = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/**
 * `POST /voice/settings`: an agent's voice and its settings in one call (the `agent_voice_settings`
 * view reads them back). Give a voice (`voiceId` / `profileId`), settings, or both.
 */
export class AgentVoiceSettingsDto {
  @IsUUID()
  agentId!: string;

  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,100}$/)
  voiceId?: string;

  @IsOptional() @IsUUID()
  profileId?: string;

  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @IsOptional() @IsNumber() @Min(SETTING_RANGES.stability[0]) @Max(SETTING_RANGES.stability[1])
  stability?: number;

  @IsOptional() @IsNumber() @Min(SETTING_RANGES.similarity[0]) @Max(SETTING_RANGES.similarity[1])
  similarityBoost?: number;

  @IsOptional() @IsNumber() @Min(SETTING_RANGES.style[0]) @Max(SETTING_RANGES.style[1])
  style?: number;

  @IsOptional() @IsNumber() @Min(SETTING_RANGES.speed[0]) @Max(SETTING_RANGES.speed[1])
  speed?: number;

  @IsOptional() @IsBoolean()
  speakerBoost?: boolean;

  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;
}

export class ChatTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString() @MinLength(1) @MaxLength(4000)
  content!: string;
}

/** `POST /voice/agents/:agentId/respond`: one turn of a conversation with an agent. */
export class AgentRespondDto {
  @IsString() @MinLength(1) @MaxLength(2000)
  message!: string;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ChatTurnDto)
  history?: ChatTurnDto[];

  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @IsOptional() @IsBoolean()
  speak?: boolean;

  @IsOptional() @IsUUID()
  sessionId?: string;
}
