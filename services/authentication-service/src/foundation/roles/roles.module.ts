import { Module } from '@nestjs/common';
import { PermissionsCatalogModule } from '../permissions/permissions.module.js';
import { RolesController } from './roles.controller.js';
import { RolesRepository } from './roles.repository.js';
import { RolesService } from './roles.service.js';

/** Foundation › Roles: read-only system roles and the organization's custom roles + assignments. */
@Module({
  imports: [PermissionsCatalogModule],
  controllers: [RolesController],
  providers: [RolesService, RolesRepository],
  exports: [RolesService],
})
export class RolesModule {}
