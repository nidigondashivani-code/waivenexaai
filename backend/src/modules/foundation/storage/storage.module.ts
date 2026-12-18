import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { join } from 'node:path';
import { AppConfigService } from '#config/app-config.service.js';
import { LocalStorageDriver } from './services/providers/local-storage.driver.js';
import { STORAGE_DRIVER, type StorageDriver } from './models/interfaces/storage-driver.js';
import { StorageController } from './controllers/storage.controller.js';
import { UploadErrorsInterceptor } from './controllers/interceptors/upload-errors.interceptor.js';
import { StorageRepository } from './models/repositories/storage.repository.js';
import { StorageService } from './services/storage.service.js';

/**
 * Foundation › Storage. Uploads stream to a temporary file (never buffered in memory), are
 * checksummed, checked against the plan quota and handed to the StorageDriver selected by
 * STORAGE_DRIVER. Other modules inject StorageService to store and read files.
 */
@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        dest: join(config.get('STORAGE_DIR'), '.uploads'),
        defParamCharset: 'utf8',
        limits: {
          fileSize: Math.min(config.get('STORAGE_MAX_UPLOAD_MB') * 1024 * 1024, 2_147_483_647),
          files: 1,
          fields: 10,
        },
      }),
    }),
  ],
  controllers: [StorageController],
  providers: [
    StorageService,
    StorageRepository,
    UploadErrorsInterceptor,
    {
      provide: STORAGE_DRIVER,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): StorageDriver => {
        const driver = config.get('STORAGE_DRIVER');
        switch (driver) {
          case 'local':
            return new LocalStorageDriver(config.get('STORAGE_DIR'));
          default:
            throw new Error(`Unsupported STORAGE_DRIVER "${String(driver)}"`);
        }
      },
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
