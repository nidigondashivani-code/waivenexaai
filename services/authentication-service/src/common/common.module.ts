import { Global, Module } from '@nestjs/common';
import { MembershipResolver } from './guards/membership-resolver.service.js';
import { RolesGuard } from './guards/roles.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { RedisService } from './cache/redis.service.js';
import { CacheService } from './cache/cache.service.js';
import { RedisThrottlerStorage } from './cache/redis-throttler.storage.js';
import { EncryptionService } from './security/encryption.service.js';
import { AccessPolicyService } from './security/access-policy.service.js';
import { DomainEventsService } from './events/domain-events.service.js';
import { PermissionResolver } from './rbac/permission-resolver.service.js';
import { MembershipRepository } from './repositories/membership.repository.js';
import { PermissionGrantsRepository } from './repositories/permission-grants.repository.js';
import { AccessPolicyRepository } from './repositories/access-policy.repository.js';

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
