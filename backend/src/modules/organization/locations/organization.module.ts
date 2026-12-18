import { Module } from '@nestjs/common';
import { LocationsController } from './controllers/locations.controller.js';
import { LocationsRepository } from './models/repositories/locations.repository.js';
import { LocationsService } from './services/locations.service.js';

/**
 * Foundation > Organization: office locations. The profile, localization, branding (incl. logo
 * upload), business hours, holidays and settings live in `src/modules/organization/management`.
 */
@Module({
  controllers: [LocationsController],
  providers: [LocationsService, LocationsRepository],
  exports: [LocationsService],
})
export class OrganizationFoundationModule {}
