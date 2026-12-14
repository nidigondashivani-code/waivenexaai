import { Module } from '@nestjs/common';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesRepository } from './workspaces.repository.js';
import { WorkspacesService } from './workspaces.service.js';

/** Workspaces: CRUD, archive/restore, members and settings (`organizations/:organizationId/workspaces`). */
@Module({ controllers: [WorkspacesController], providers: [WorkspacesService, WorkspacesRepository], exports: [WorkspacesService] })
export class WorkspacesModule {}
