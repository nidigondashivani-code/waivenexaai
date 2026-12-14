import { Module } from '@nestjs/common';
import { OrganizationManagementController } from './organization-management.controller.js';
import { ReferenceDataController } from './reference-data.controller.js';
import { OrganizationProfileService } from './organization-profile.service.js';
import { BrandingService } from './branding.service.js';
import { BusinessHoursService } from './business-hours.service.js';
import { HolidaysService } from './holidays.service.js';
import { OrganizationSettingsService } from './organization-settings.service.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';

@Module({
  controllers: [OrganizationManagementController, ReferenceDataController],
  providers: [
    OrganizationProfileService,
    BrandingService,
    BusinessHoursService,
    HolidaysService,
    OrganizationSettingsService,
    OrganizationChangeRecorder,
  ],
})
export class OrganizationManagementModule {}
