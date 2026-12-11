import { Global, Module } from '@nestjs/common';
import { MembershipResolver } from './guards/membership-resolver.service.js';
import { RolesGuard } from './guards/roles.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';

@Global()
@Module({
  providers: [MembershipResolver, RolesGuard, PermissionsGuard],
  exports: [MembershipResolver, RolesGuard, PermissionsGuard],
})
export class CommonModule {}
