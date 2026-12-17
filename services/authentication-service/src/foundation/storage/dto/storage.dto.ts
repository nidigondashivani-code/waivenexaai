import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination.js';
import { STORAGE_CATEGORIES, type StorageCategoryName } from '../utils/storage-rules.js';

export const FILE_SORT = ['name', 'size', 'createdAt'] as const;

export class ListFilesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: STORAGE_CATEGORIES })
  @IsOptional() @IsIn(STORAGE_CATEGORIES)
  category?: StorageCategoryName;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  workspaceId?: string;

  @ApiPropertyOptional({ enum: FILE_SORT, default: 'createdAt' })
  @IsOptional() @IsIn(FILE_SORT)
  declare sort?: (typeof FILE_SORT)[number];
}

/** Multipart fields sent with the `file` part. */
export class UploadFileDto {
  @ApiPropertyOptional({ enum: STORAGE_CATEGORIES, description: 'Override the category inferred from the MIME type' })
  @IsOptional() @IsIn(STORAGE_CATEGORIES)
  category?: StorageCategoryName;

  @ApiPropertyOptional({ format: 'uuid', description: 'Workspace the file belongs to' })
  @IsOptional() @IsUUID()
  workspaceId?: string;
}

export class DownloadQueryDto {
  @ApiPropertyOptional({ description: 'Serve inline (images that can be previewed only)' })
  @IsOptional() @Transform(({ value }) => value === true || value === 'true' || value === '1') @IsBoolean()
  inline?: boolean;
}

/** File as stored by multer's disk engine. */
export interface UploadedDiskFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}
