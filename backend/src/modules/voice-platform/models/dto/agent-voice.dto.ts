import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { VOICE_PROVIDER_KEYS, type VoiceSettings } from '../interfaces/voice-provider.interface.js';
import { IsVoiceSettings, SETTING_RANGES, ToList } from '#modules/voice-platform/controllers/validators/voice.validators.js';
import { VoiceListQueryDto } from './list.dto.js';

/**
 * Voice configuration of an agent. Either link an existing profile (`profileId`), or pick a voice
 * (`voiceId`, optionally with `providerKey`, settings and language): the agent then gets its own
 * profile, created or updated in place. `profileId: null` removes the agent's voice.
 */
export class AgentVoiceConfigDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  profileId?: string | null;

  @ApiPropertyOptional({ enum: VOICE_PROVIDER_KEYS, description: 'Provider of `voiceId` when it is a provider voice id' })
  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @ApiPropertyOptional({ description: 'Library voice id or provider voice id' })
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,100}$/)
  voiceId?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsVoiceSettings({ partial: true })
  settings?: Partial<VoiceSettings>;

  @ApiPropertyOptional({ example: 'en-US' })
  @IsOptional() @IsString() @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
  language?: string;
}

export class AgentVoiceTestDto {
  @ApiPropertyOptional({ description: "Text to speak (default: the agent's greeting)" })
  @IsOptional() @IsString() @MaxLength(1000)
  text?: string;
}

export const VOICE_AGENT_STATUSES = ['DRAFT', 'TESTING', 'PUBLISHED', 'PAUSED', 'ARCHIVED'] as const;

/** `GET /voice/agents`: the agents an organization can give a voice to. */
export class AgentListQueryDto extends VoiceListQueryDto {
  @ApiPropertyOptional({ type: [String], enum: VOICE_AGENT_STATUSES, description: 'Comma separated or repeated' })
  @IsOptional() @ToList() @IsIn(VOICE_AGENT_STATUSES, { each: true })
  status?: (typeof VOICE_AGENT_STATUSES)[number][];

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(40)
  template?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ description: 'Only agents using this voice profile' })
  @IsOptional() @IsUUID()
  voiceProfileId?: string;
}

const BCP47 = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

/**
 * `POST /voice/settings`: an agent's voice and its settings in one call (the `agent_voice_settings`
 * view reads them back). Give a voice (`voiceId` / `profileId`), settings, or both.
 */
export class AgentVoiceSettingsDto {
  @ApiProperty()
  @IsUUID()
  agentId!: string;

  @ApiPropertyOptional({ description: 'Library voice id or provider (ElevenLabs) voice id' })
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{1,100}$/)
  voiceId?: string;

  @ApiPropertyOptional({ description: 'Use an existing voice profile instead of a voice' })
  @IsOptional() @IsUUID()
  profileId?: string;

  @ApiPropertyOptional({ enum: VOICE_PROVIDER_KEYS })
  @IsOptional() @IsIn(VOICE_PROVIDER_KEYS)
  providerKey?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional() @IsNumber() @Min(SETTING_RANGES.stability[0]) @Max(SETTING_RANGES.stability[1])
  stability?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional() @IsNumber() @Min(SETTING_RANGES.similarity[0]) @Max(SETTING_RANGES.similarity[1])
  similarityBoost?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1, description: 'Style exaggeration (speaking style)' })
  @IsOptional() @IsNumber() @Min(SETTING_RANGES.style[0]) @Max(SETTING_RANGES.style[1])
  style?: number;

  @ApiPropertyOptional({ minimum: 0.5, maximum: 2, description: 'Speaking speed (ElevenLabs applies 0.7 … 1.2)' })
  @IsOptional() @IsNumber() @Min(SETTING_RANGES.speed[0]) @Max(SETTING_RANGES.speed[1])
  speed?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  speakerBoost?: boolean;

  @ApiPropertyOptional({ example: 'en-US', description: "The agent's language preference for speech" })
  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;
}

export class ChatTurnDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(4000)
  content!: string;
}

/** `POST /voice/agents/:agentId/respond`: one turn of a conversation with an agent. */
export class AgentRespondDto {
  @ApiProperty({ description: "The user's message" })
  @IsString() @MinLength(1) @MaxLength(2000)
  message!: string;

  @ApiPropertyOptional({ type: [ChatTurnDto], description: 'Earlier turns, oldest first (at most 20); the server keeps no conversation state' })
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ChatTurnDto)
  history?: ChatTurnDto[];

  @ApiPropertyOptional({ example: 'en-US', description: "Reply language (default: the agent's primary language)" })
  @IsOptional() @IsString() @Matches(BCP47, { message: 'language must be a BCP 47 tag' })
  language?: string;

  @ApiPropertyOptional({ default: true, description: 'Also synthesize the reply with the agent voice' })
  @IsOptional() @IsBoolean()
  speak?: boolean;
}
