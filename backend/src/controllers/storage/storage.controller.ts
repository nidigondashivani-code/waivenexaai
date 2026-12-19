import { StreamedFile } from '#app/helpers/streamed-file.js';
import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { DownloadQueryDto, ListFilesQueryDto, UploadFileDto, type UploadedDiskFile } from '#app/dto/storage/storage.dto.js';
import { contentDisposition } from '#app/utils/storage/storage-rules.js';
import { StorageService } from '#app/services/storage/storage.service.js';

export class StorageController {
  constructor(private readonly storage: StorageService) {}

  /** Bytes and file counts per category, plan quota and upload limit */
  usage = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.storage.usage(organizationId));
  };

  /** List files (search by name, category / workspace filter, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListFilesQueryDto>(req);
    return reply(res, 200, await this.storage.list(organizationId, query));
  };

  /** Upload a file (multipart "file") */
  upload = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const file = req.file as UploadedDiskFile | undefined;
    const dto = validatedBody<UploadFileDto>(req);
    return reply(res, 201, await this.storage.upload(organizationId, req.membership?.userId ?? null, file, dto));
  };

  /** File metadata */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'fileId');
    return reply(res, 200, await this.storage.get(organizationId, id));
  };

  /** Download the file (inline=true previews safe image types) */
  download = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'fileId');
    const query = validatedQuery<DownloadQueryDto>(req);
    const { file, stream } = await this.storage.open(organizationId, id);
    const inline = !!query.inline && file.previewable;
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    return reply(res, 200, new StreamedFile(stream, {
      type: file.mimeType,
      disposition: contentDisposition(inline ? 'inline' : 'attachment', file.name),
      length: file.size,
    }));
  };

  /** Delete a file */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'fileId');
    return reply(res, 200, await this.storage.remove(organizationId, id));
  };
}
