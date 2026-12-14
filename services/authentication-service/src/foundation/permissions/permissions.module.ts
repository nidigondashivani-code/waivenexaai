import { Module } from '@nestjs/common';
import { PermissionCatalogService } from './permission-catalog.service.js';
import { PermissionsController } from './permissions.controller.js';
import { PermissionsService } from './permissions.service.js';

/** Foundation › Permissions: catalog, custom permissions, per-user overrides and the role matrix. */
@Module({
  controllers: [PermissionsController],
  providers: [PermissionCatalogService, PermissionsService],
  exports: [PermissionCatalogService],
})
export class PermissionsCatalogModule {}
