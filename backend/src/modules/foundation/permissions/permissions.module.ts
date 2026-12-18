import { Module } from '@nestjs/common';
import { PermissionCatalogService } from './services/permission-catalog.service.js';
import { PermissionsController } from './controllers/permissions.controller.js';
import { PermissionsRepository } from './models/repositories/permissions.repository.js';
import { PermissionsService } from './services/permissions.service.js';

/** Foundation › Permissions: catalog, custom permissions, per-user overrides and the role matrix. */
@Module({
  controllers: [PermissionsController],
  providers: [PermissionCatalogService, PermissionsService, PermissionsRepository],
  exports: [PermissionCatalogService],
})
export class PermissionsCatalogModule {}
