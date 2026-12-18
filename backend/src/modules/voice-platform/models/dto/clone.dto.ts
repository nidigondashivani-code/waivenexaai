import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { ParseJson, ToBool } from '#modules/voice-platform/controllers/validators/voice.validators.js';

/** Multipart fields of `POST clones` (the audio samples are the `files` parts). */
export class CreateCloneDto {
  @ApiProperty()
  @IsString() @MinLength(1) @MaxLength(80)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: ['instant', 'professional'], default: 'instant' })
  @IsOptional() @IsIn(['instant', 'professional'])
  type?: 'instant' | 'professional';

  @ApiPropertyOptional({ example: 'en-US' })
  @IsOptional() @IsString() @MaxLength(20)
  language?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(20)
  gender?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(40)
  accent?: string;

  @ApiProperty({ description: 'Name of the person whose voice is cloned' })
  @IsString() @MinLength(2) @MaxLength(120)
  speakerName!: string;

  @ApiProperty({ description: 'The speaker consented to having their voice cloned' })
  @ToBool() @IsBoolean()
  consent!: boolean;

  @ApiPropertyOptional({ enum: ['private', 'team', 'organization'], default: 'private' })
  @IsOptional() @IsIn(['private', 'team', 'organization'])
  visibility?: 'private' | 'team' | 'organization';

  @ApiPropertyOptional({ description: 'JSON array of user ids the clone is shared with' })
  @IsOptional() @ParseJson() @IsArray() @IsUUID('all', { each: true })
  userIds?: string[];

  @ApiPropertyOptional()
  @IsOptional() @ToBool() @IsBoolean()
  removeBackgroundNoise?: boolean;

  @ApiPropertyOptional({ description: 'JSON array: duration (s) of each sample as measured by the browser' })
  @IsOptional() @ParseJson() @IsArray()
  durations?: (number | null)[];

  @ApiPropertyOptional({ description: 'JSON array: "upload" | "recording" per sample' })
  @IsOptional() @ParseJson() @IsArray() @IsIn(['upload', 'recording'], { each: true })
  sources?: ('upload' | 'recording')[];
}

export class RetryCloneDto {
  @IsOptional() @ParseJson() @IsArray()
  durations?: (number | null)[];

  @IsOptional() @ParseJson() @IsArray() @IsIn(['upload', 'recording'], { each: true })
  sources?: ('upload' | 'recording')[];
}

class ClonePermissionsDto {
  @IsIn(['private', 'team', 'organization'])
  visibility!: 'private' | 'team' | 'organization';

  @IsArray() @IsUUID('all', { each: true })
  userIds!: string[];
}

export class UpdateCloneDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional() @ValidateNested() @Type(() => ClonePermissionsDto)
  permissions?: ClonePermissionsDto;
}

export class CloneListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['PROCESSING', 'READY', 'FAILED'] })
  @IsOptional() @IsIn(['PROCESSING', 'READY', 'FAILED', 'processing', 'ready', 'failed'])
  status?: string;
}

export class ClonePreviewDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  text?: string;
}

/** A sample as multer hands it over (memory storage). */
export interface UploadedSample {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
