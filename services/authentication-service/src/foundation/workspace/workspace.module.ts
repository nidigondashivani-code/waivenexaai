import { Module } from '@nestjs/common';

/**
 * Foundation > Workspaces. The implementation lives in `src/workspaces` (WorkspacesModule, imported by
 * AppModule since before the Foundation existed): CRUD, archive / restore, members and settings under
 * `organizations/:organizationId/workspaces`. This module is kept so the Foundation module list stays
 * complete; it registers nothing to avoid duplicate routes.
 */
@Module({})
export class WorkspaceFoundationModule {}
