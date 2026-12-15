import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';
import { VOICE_PROVIDER_KEYS, type VoiceSettings } from '../interfaces/voice-provider.interface.js';
import { IsVoiceSettings, ToList } from '../validators/voice.validators.js';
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
