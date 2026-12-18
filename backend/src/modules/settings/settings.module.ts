import { Module } from '@nestjs/common';
import { SettingsController } from './controllers/settings.controller.js';
import { SettingsRepository } from './models/repositories/settings.repository.js';
import { SettingsService } from './services/settings.service.js';

/**
 * Foundation › Settings: organization AI defaults (stored values only; no AI runs here). General,
 * localization and branding settings are served by the organization-management module.
 */
@Module({
  controllers: [SettingsController],
  providers: [SettingsService, SettingsRepository],
  exports: [SettingsService],
})
export class SettingsModule {}
