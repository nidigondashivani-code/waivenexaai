import { Global, Module } from '@nestjs/common';
import { MembershipResolver } from './controllers/guards/membership-resolver.service.js';
import { RolesGuard } from './controllers/guards/roles.guard.js';
import { PermissionsGuard } from './controllers/guards/permissions.guard.js';
import { RedisService } from './services/cache/redis.service.js';
import { CacheService } from './services/cache/cache.service.js';
import { RedisThrottlerStorage } from './services/cache/redis-throttler.storage.js';
import { EncryptionService } from './services/security/encryption.service.js';
import { AccessPolicyService } from './services/security/access-policy.service.js';
import { DomainEventsService } from './services/events/domain-events.service.js';
import { PermissionResolver } from './services/rbac/permission-resolver.service.js';
import { MembershipRepository } from './models/repositories/membership.repository.js';
import { PermissionGrantsRepository } from './models/repositories/permission-grants.repository.js';
import { AccessPolicyRepository } from './models/repositories/access-policy.repository.js';

/** Cross-cutting infrastructure available to every module without importing it. */
@Global()
@Module({
  providers: [
    MembershipRepository,
    PermissionGrantsRepository,
    AccessPolicyRepository,
    RedisService,
    CacheService,
    RedisThrottlerStorage,
    EncryptionService,
    DomainEventsService,
    PermissionResolver,
    AccessPolicyService,
    MembershipResolver,
    RolesGuard,
    PermissionsGuard,
  ],
  exports: [
    RedisService,
    CacheService,
    RedisThrottlerStorage,
    EncryptionService,
    DomainEventsService,
    PermissionResolver,
    AccessPolicyService,
    MembershipResolver,
    RolesGuard,
    PermissionsGuard,
  ],
})
export class CommonModule {}
