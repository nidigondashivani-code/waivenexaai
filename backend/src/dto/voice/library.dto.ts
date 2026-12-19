import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { VoiceListQueryDto } from './list.dto.js';
import { VOICE_PROVIDER_KEYS } from '#app/interfaces/voice/voice-provider.interface.js';
import { ToBool, ToList } from '#app/validators/voice/voice.validators.js';

export class LibraryQueryDto extends VoiceListQueryDto {
  @IsOptional() @ToList() @IsIn(VOICE_PROVIDER_KEYS, { each: true })
  providerKey?: string[];

  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(20, { each: true })
  language?: string[];

  @IsOptional() @ToList() @IsIn(['male', 'female', 'neutral'], { each: true })
  gender?: string[];

  @IsOptional() @ToList() @IsIn(['young', 'middle_aged', 'old'], { each: true })
  age?: string[];

  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(60, { each: true })
  accent?: string[];

  @IsOptional() @ToList() @IsIn(['premade', 'professional', 'cloned', 'generated', 'community'], { each: true })
  category?: string[];

  @IsOptional() @ToList() @IsIn(['standard', 'high', 'studio'], { each: true })
  quality?: string[];

  @IsOptional() @ToList() @IsString({ each: true }) @MaxLength(60, { each: true })
  tag?: string[];

  @IsOptional() @ToBool() @IsBoolean()
  favorite?: boolean;

  @IsOptional() @ToBool() @IsBoolean()
  synced?: boolean;

  @IsOptional() @ToBool() @IsBoolean()
  refresh?: boolean;
}

export class VoiceDetailQueryDto {
  @IsOptional() @ToBool() @IsBoolean()
  live?: boolean;
}

export class FavoriteDto {
  @IsBoolean()
  favorite!: boolean;
}
