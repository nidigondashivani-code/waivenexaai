import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { STORAGE_CATEGORIES, type StorageCategoryName } from '#app/utils/storage/storage-rules.js';

export const FILE_SORT = ['name', 'size', 'createdAt'] as const;

export class ListFilesQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(STORAGE_CATEGORIES)
  category?: StorageCategoryName;

  @IsOptional() @IsUUID()
  workspaceId?: string;

  @IsOptional() @IsIn(FILE_SORT)
  declare sort?: (typeof FILE_SORT)[number];
}

/** Multipart fields sent with the `file` part. */
export class UploadFileDto {
  @IsOptional() @IsIn(STORAGE_CATEGORIES)
  category?: StorageCategoryName;

  @IsOptional() @IsUUID()
  workspaceId?: string;
}

export class DownloadQueryDto {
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
