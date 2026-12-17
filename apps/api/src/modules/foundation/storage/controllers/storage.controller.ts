import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { DownloadQueryDto, ListFilesQueryDto, UploadFileDto, type UploadedDiskFile } from '../models/dto/storage.dto.js';
import { contentDisposition, STORAGE_CATEGORIES } from '../services/utils/storage-rules.js';
import { StorageService } from '../services/storage.service.js';
import { UploadErrorsInterceptor } from './interceptors/upload-errors.interceptor.js';

@ApiTags('storage')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/storage')
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Get('usage')
  @Permissions('storage:read')
  @ApiOperation({ summary: 'Bytes and file counts per category, plan quota and upload limit' })
  usage(@OrgId() organizationId: string) {
    return this.storage.usage(organizationId);
  }

  @Get('files')
  @Permissions('storage:read')
  @ApiOperation({ summary: 'List files (search by name, category / workspace filter, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListFilesQueryDto) {
    return this.storage.list(organizationId, query);
  }

  @Post('files')
  @Permissions('storage:create')
  @UseInterceptors(UploadErrorsInterceptor, FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        category: { type: 'string', enum: [...STORAGE_CATEGORIES] },
        workspaceId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload a file (multipart "file")' })
  @ApiResponse({ status: 413, type: ErrorResponseDto, description: 'FILE_TOO_LARGE / STORAGE_QUOTA_EXCEEDED' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'FILE_REQUIRED / FILE_TYPE_NOT_ALLOWED / FILE_EMPTY' })
  upload(
    @OrgId() organizationId: string,
    @UploadedFile() file: UploadedDiskFile | undefined,
    @Body() dto: UploadFileDto,
    @Req() req: Request,
  ) {
    return this.storage.upload(organizationId, req.membership?.userId ?? null, file, dto);
  }

  @Get('files/:fileId')
  @Permissions('storage:read')
  @ApiOperation({ summary: 'File metadata' })
  get(@OrgId() organizationId: string, @UuidParam('fileId') id: string) {
    return this.storage.get(organizationId, id);
  }

  @Get('files/:fileId/download')
  @Permissions('storage:read')
  @ApiOperation({ summary: 'Download the file (inline=true previews safe image types)' })
  async download(
    @OrgId() organizationId: string,
    @UuidParam('fileId') id: string,
    @Query() query: DownloadQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { file, stream } = await this.storage.open(organizationId, id);
    const inline = !!query.inline && file.previewable;
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(stream, {
      type: file.mimeType,
      disposition: contentDisposition(inline ? 'inline' : 'attachment', file.name),
      length: file.size,
    });
  }

  @Delete('files/:fileId')
  @Permissions('storage:delete')
  @ApiOperation({ summary: 'Delete a file' })
  remove(@OrgId() organizationId: string, @UuidParam('fileId') id: string) {
    return this.storage.remove(organizationId, id);
  }
}
