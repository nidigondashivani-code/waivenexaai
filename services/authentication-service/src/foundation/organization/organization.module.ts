import { Module } from '@nestjs/common';
import { LocationsController } from './locations.controller.js';
import { LocationsService } from './locations.service.js';

/**
 * Foundation > Organization: office locations. The profile, localization, branding (incl. logo
 * upload), business hours, holidays and settings live in `src/organization-management`.
 */
@Module({
  controllers: [LocationsController],
  providers: [LocationsService],
  exports: [LocationsService],
})
export class OrganizationFoundationModule {}
