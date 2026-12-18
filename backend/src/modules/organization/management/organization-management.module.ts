import { Module } from '@nestjs/common';
import { OrganizationManagementController } from './controllers/organization-management.controller.js';
import { ReferenceDataController } from './controllers/reference-data.controller.js';
import { OrganizationProfileService } from './services/organization-profile.service.js';
import { BrandingService } from './services/branding.service.js';
import { BusinessHoursService } from './services/business-hours.service.js';
import { HolidaysService } from './services/holidays.service.js';
import { OrganizationSettingsService } from './services/organization-settings.service.js';
import { OrganizationChangeRecorder } from './services/organization-change-recorder.service.js';
import { OrganizationProfileRepository } from './models/repositories/organization-profile.repository.js';
import { BrandingRepository } from './models/repositories/branding.repository.js';
import { BusinessHoursRepository } from './models/repositories/business-hours.repository.js';
import { HolidaysRepository } from './models/repositories/holidays.repository.js';
import { OrganizationSettingsRepository } from './models/repositories/organization-settings.repository.js';

@Module({
  controllers: [OrganizationManagementController, ReferenceDataController],
  providers: [
    OrganizationProfileService,
    BrandingService,
    BusinessHoursService,
    HolidaysService,
    OrganizationSettingsService,
    OrganizationChangeRecorder,
    OrganizationProfileRepository,
    BrandingRepository,
    BusinessHoursRepository,
    HolidaysRepository,
    OrganizationSettingsRepository,
  ],
})
export class OrganizationManagementModule {}
