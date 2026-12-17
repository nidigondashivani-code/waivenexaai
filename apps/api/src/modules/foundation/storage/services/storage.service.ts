import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { AppConfigService } from '#config/app-config.service.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import type { UserSummary } from '#shared/models/entities/user-summary.js';
import type { ListFilesQueryDto, UploadedDiskFile, UploadFileDto } from '../models/dto/storage.dto.js';
import { STORAGE_DRIVER, StorageObjectNotFound, type StorageDriver } from '../models/interfaces/storage-driver.js';
import {
  inferCategory,
  isBlockedFile,
  PREVIEWABLE_MIME,
  sanitizeFileName,
  STORAGE_CATEGORIES,
  storageQuotaBytes,
  type StorageCategoryName,
} from './utils/storage-rules.js';
import { StorageRepository } from '../models/repositories/storage.repository.js';

const MODULE = 'storage';
/** Usage percentages that notify billing managers when an upload crosses them. */
const USAGE_THRESHOLDS = [80, 95] as const;
const MAX_INT = 2_147_483_647;

interface FileRow {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: string;
  checksum: string;
  workspaceId: string | null;
  uploadedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toFileView(f: FileRow, uploader: UserSummary | null) {
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    category: f.category as StorageCategoryName,
    checksum: f.checksum,
    workspaceId: f.workspaceId ?? null,
    uploadedBy: uploader,
    previewable: PREVIEWABLE_MIME.has(f.mimeType),
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}
export type FileView = ReturnType<typeof toFileView>;

/**
 * Organization file storage: upload (category inferred from MIME, SHA-256 checksum, plan quota),
 * list, download and delete. Bytes go through the configured StorageDriver; the database keeps
 * metadata only. Business modules (knowledge bases, call recordings, exports) store files here.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger('Storage');

  constructor(
    private readonly repo: StorageRepository,
    @Inject(STORAGE_DRIVER) private readonly driver: StorageDriver,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  get maxUploadBytes(): number {
    return Math.min(this.config.get('STORAGE_MAX_UPLOAD_MB') * 1024 * 1024, MAX_INT);
  }

  async list(organizationId: string, q: ListFilesQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    const users = await this.repo.users(rows.map((r) => r.uploadedById));
    return paginated(
      rows.map((r) => toFileView(r, r.uploadedById ? (users.get(r.uploadedById) ?? null) : null)),
      total,
      q,
    );
  }

  async get(organizationId: string, id: string): Promise<FileView> {
    const row = await this.require(organizationId, id);
    return this.view(row);
  }

  async upload(organizationId: string, userId: string | null, file: UploadedDiskFile | undefined, dto: UploadFileDto): Promise<FileView> {
    if (!file) throw new BadRequestException({ message: 'Attach a file in the "file" field', code: 'FILE_REQUIRED' });
    try {
      const name = sanitizeFileName(file.originalname);
      if (isBlockedFile(name)) {
        throw new BadRequestException({ message: 'Executable files and scripts cannot be uploaded', code: 'FILE_TYPE_NOT_ALLOWED' });
      }
      if (file.size <= 0) throw new BadRequestException({ message: 'The file is empty', code: 'FILE_EMPTY' });
      if (file.size > this.maxUploadBytes) throw fileTooLarge(this.maxUploadBytes);
      if (dto.workspaceId && !(await this.repo.workspaceExists(organizationId, dto.workspaceId))) {
        throw new NotFoundException({ message: 'Workspace not found', code: 'WORKSPACE_NOT_FOUND' });
      }

      const { usedBytes, quotaBytes } = await this.quota(organizationId);
      if (quotaBytes !== null && usedBytes + file.size > quotaBytes) {
        throw new PayloadTooLargeException({
          message: 'Your organization is out of storage. Delete files or upgrade the plan.',
          code: 'STORAGE_QUOTA_EXCEEDED',
          details: { usedBytes, quotaBytes, fileSize: file.size },
        });
      }

      const mimeType = (file.mimetype || 'application/octet-stream').toLowerCase().slice(0, 200);
      const checksum = await sha256(createReadStream(file.path));
      const now = new Date();
      const storageKey = `${organizationId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
      await this.driver.put(storageKey, createReadStream(file.path));

      let row: FileRow;
      try {
        row = await this.repo.create({
          organizationId,
          workspaceId: dto.workspaceId ?? null,
          name,
          mimeType,
          size: file.size,
          category: dto.category ?? inferCategory(mimeType, name),
          storageKey,
          checksum,
          uploadedById: userId,
        });
      } catch (err) {
        await this.driver.delete(storageKey).catch(() => undefined);
        throw err;
      }

      await this.audit.created(MODULE, 'StoredFile', row, organizationId);
      this.events.publish(
        'file.uploaded',
        organizationId,
        { id: row.id, name: row.name, size: row.size, category: row.category, mimeType: row.mimeType },
        { target: { type: 'file', id: row.id } },
      );
      this.checkThresholds(organizationId, usedBytes, usedBytes + file.size, quotaBytes);
      return this.view(row);
    } finally {
      await rm(file.path, { force: true }).catch(() => undefined);
    }
  }

  /** Stream + headers for a download. Inline only for images a browser renders safely. */
  async open(organizationId: string, id: string): Promise<{ file: FileView; stream: Readable }> {
    const row = await this.require(organizationId, id);
    try {
      const stream = await this.driver.get(row.storageKey);
      return { file: await this.view(row), stream };
    } catch (err) {
      if (err instanceof StorageObjectNotFound) {
        this.logger.error(`File ${id} has metadata but no content in the ${this.driver.name} driver`);
        throw new NotFoundException({ message: 'The file content is missing', code: 'FILE_CONTENT_MISSING' });
      }
      throw err;
    }
  }

  async remove(organizationId: string, id: string) {
    const row = await this.require(organizationId, id);
    await this.repo.softDelete(id);
    await this.driver.delete(row.storageKey).catch((err: Error) =>
      this.logger.warn(`Could not delete the content of file ${id}: ${err.message}`),
    );
    await this.audit.deleted(MODULE, 'StoredFile', row, organizationId);
    this.events.publish('file.deleted', organizationId, { id, name: row.name, size: row.size }, { target: { type: 'file', id } });
    return { success: true };
  }

  async usage(organizationId: string) {
    const [{ usedBytes, quotaBytes, planKey }, groups] = await Promise.all([this.quota(organizationId), this.repo.byCategory(organizationId)]);
    const byCat = new Map(groups.map((g) => [g.category as string, g]));
    const categories = STORAGE_CATEGORIES.map((category) => {
      const g = byCat.get(category);
      return { category, bytes: g?._sum.size ?? 0, count: g?._count._all ?? 0 };
    });
    return {
      usedBytes,
      fileCount: categories.reduce((t, c) => t + c.count, 0),
      quotaBytes,
      planKey,
      maxUploadBytes: this.maxUploadBytes,
      categories,
    };
  }

  /** Used bytes and the plan quota (null = unlimited). */
  async quota(organizationId: string): Promise<{ usedBytes: number; quotaBytes: number | null; planKey: string }> {
    const [usedBytes, planKey] = await Promise.all([this.repo.usedBytes(organizationId), this.repo.planKey(organizationId)]);
    return { usedBytes, quotaBytes: storageQuotaBytes(planKey), planKey: planKey ?? 'free' };
  }

  private checkThresholds(organizationId: string, before: number, after: number, quota: number | null) {
    if (!quota) return;
    const crossed = USAGE_THRESHOLDS.filter((t) => (before / quota) * 100 < t && (after / quota) * 100 >= t).pop();
    if (crossed) {
      this.events.publish(
        'billing.usage_threshold',
        organizationId,
        { metric: 'storage', percent: crossed, used: after, limit: quota },
        { actor: { type: 'system', id: null, label: 'System' } },
      );
    }
  }

  private async view(row: FileRow): Promise<FileView> {
    const users = await this.repo.users([row.uploadedById]);
    return toFileView(row, row.uploadedById ? (users.get(row.uploadedById) ?? null) : null);
  }

  private async require(organizationId: string, id: string) {
    const row = await this.repo.findById(organizationId, id);
    if (!row) throw new NotFoundException({ message: 'File not found', code: 'FILE_NOT_FOUND' });
    return row;
  }
}

export function fileTooLarge(maxBytes: number) {
  return new PayloadTooLargeException({
    message: `Files can be at most ${Math.round(maxBytes / 1024 / 1024)} MB`,
    code: 'FILE_TOO_LARGE',
    details: { maxBytes },
  });
}

async function sha256(stream: Readable): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
