import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { ParseJson, ToBool } from '#app/validators/voice/voice.validators.js';

/** Multipart fields of `POST clones` (the audio samples are the `files` parts). */
export class CreateCloneDto {
  @IsString() @MinLength(1) @MaxLength(80)
  name!: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsIn(['instant', 'professional'])
  type?: 'instant' | 'professional';

  @IsOptional() @IsString() @MaxLength(20)
  language?: string;

  @IsOptional() @IsString() @MaxLength(20)
  gender?: string;

  @IsOptional() @IsString() @MaxLength(40)
  accent?: string;

  @IsString() @MinLength(2) @MaxLength(120)
  speakerName!: string;

  @ToBool() @IsBoolean()
  consent!: boolean;

  @IsOptional() @IsIn(['private', 'team', 'organization'])
  visibility?: 'private' | 'team' | 'organization';

  @IsOptional() @ParseJson() @IsArray() @IsUUID('all', { each: true })
  userIds?: string[];

  /** Sector the voice belongs to: `team` visibility shares it with that department. */
  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @ToBool() @IsBoolean()
  removeBackgroundNoise?: boolean;

  @IsOptional() @ParseJson() @IsArray()
  durations?: (number | null)[];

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
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80)
  name?: string;

  @IsOptional() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @ValidateNested() @Type(() => ClonePermissionsDto)
  permissions?: ClonePermissionsDto;
}

export class CloneListQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(['PROCESSING', 'READY', 'FAILED', 'processing', 'ready', 'failed'])
  status?: string;

  @IsOptional() @IsUUID()
  departmentId?: string;
}

export class ClonePreviewDto {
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
