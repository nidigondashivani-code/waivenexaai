import { Injectable, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import { AppConfigService } from '#config/app-config.service.js';
import { LocalStorageDriver } from '#modules/foundation/storage/services/providers/local-storage.driver.js';
import type { StorageDriver } from '#modules/foundation/storage/models/interfaces/storage-driver.js';

/**
 * Where generated audio goes (VOICE_AUDIO_STORAGE): `none` keeps metadata only (the default: audio is
 * returned to the caller and not retained), `local` also writes it under STORAGE_DIR/voice/. Other
 * backends (S3, GCS) implement the same StorageDriver and are selected here.
 */
@Injectable()
export class VoiceAudioStorage {
  private readonly logger = new Logger('VoiceAudioStorage');
  private readonly driver: StorageDriver | null;
  readonly mode: 'none' | 'local';

  constructor(config: AppConfigService) {
    this.mode = config.get('VOICE_AUDIO_STORAGE');
    this.driver = this.mode === 'local' ? new LocalStorageDriver(config.get('STORAGE_DIR')) : null;
  }

  get enabled() {
    return !!this.driver;
  }

  static keyFor(organizationId: string, generationId: string, contentType: string) {
    const ext = contentType.includes('mpeg') ? 'mp3' : contentType.includes('ogg') ? 'ogg' : contentType.includes('wav') ? 'wav' : 'bin';
    return `voice/${organizationId}/generations/${generationId}.${ext}`;
  }

  /** Stores the audio; returns the key, or null when storage is off or the write failed (never fails the request). */
  async put(key: string, audio: Buffer): Promise<string | null> {
    if (!this.driver) return null;
    try {
      await this.driver.put(key, Readable.from(audio));
      return key;
    } catch (e) {
      this.logger.error(`Could not store generated audio ${key}: ${(e as Error).message}`);
      return null;
    }
  }

  async get(key: string): Promise<Readable | null> {
    if (!this.driver) return null;
    try {
      return await this.driver.get(key);
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await this.driver?.delete(key).catch(() => undefined);
  }
}
