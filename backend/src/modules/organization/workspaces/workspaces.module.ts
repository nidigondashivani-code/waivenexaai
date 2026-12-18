import { Module } from '@nestjs/common';
import { WorkspacesController } from './controllers/workspaces.controller.js';
import { WorkspacesRepository } from './models/repositories/workspaces.repository.js';
import { WorkspacesService } from './services/workspaces.service.js';

/** Workspaces: CRUD, archive/restore, members and settings (`organizations/:organizationId/workspaces`). */
@Module({ controllers: [WorkspacesController], providers: [WorkspacesService, WorkspacesRepository], exports: [WorkspacesService] })
export class WorkspacesModule {}
