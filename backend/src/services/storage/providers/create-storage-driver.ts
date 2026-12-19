import type { AppConfigService } from '#app/config/app-config.service.js';
import type { StorageDriver } from '#app/interfaces/storage/storage-driver.js';
import { LocalStorageDriver } from './local-storage.driver.js';

/** The driver selected by STORAGE_DRIVER. Add a provider by implementing StorageDriver and a case here. */
export function createStorageDriver(config: AppConfigService): StorageDriver {
  const driver: string = config.get('STORAGE_DRIVER');
  switch (driver) {
    case 'local':
      return new LocalStorageDriver(config.get('STORAGE_DIR'));
    default:
      throw new Error(`Unsupported STORAGE_DRIVER "${driver}"`);
  }
}
