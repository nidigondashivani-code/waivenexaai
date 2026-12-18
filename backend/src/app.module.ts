import { Module } from '@nestjs/common';
import { KnowledgeModule } from './modules/knowledge-platform/knowledge.module.js';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { RedisThrottlerStorage } from './common/services/cache/redis-throttler.storage.js';
import { FoundationModule } from './modules/foundation/foundation.module.js';
import { VoiceModule } from './modules/voice-platform/voice.module.js';
import { AppConfigModule } from './config/config.module.js';
import { AppConfigService } from './config/app-config.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { MailModule } from './shared/services/mail/mail.module.js';
import { CommonModule } from './common/common.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { OrganizationsModule } from './modules/organization/organizations/organizations.module.js';
import { WorkspacesModule } from './modules/organization/workspaces/workspaces.module.js';
import { OrganizationManagementModule } from './modules/organization/management/organization-management.module.js';
import { HealthModule } from './common/health/health.module.js';
import { JwtAuthGuard } from './common/controllers/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/controllers/guards/roles.guard.js';
import { PermissionsGuard } from './common/controllers/guards/permissions.guard.js';
import { AllExceptionsFilter } from './common/controllers/filters/all-exceptions.filter.js';

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService, RedisThrottlerStorage],
      useFactory: (config: AppConfigService, storage: RedisThrottlerStorage) => ({
        throttlers: [{ name: 'default', ttl: config.get('THROTTLE_TTL_MS'), limit: config.get('THROTTLE_LIMIT') }],
        // Redis-backed counters shared by every replica (in-memory fallback without REDIS_URL).
        storage,
      }),
    }),
    PrismaModule,
    HealthModule,
    MailModule,
    AuthModule,
    OrganizationsModule,
    WorkspacesModule,
    OrganizationManagementModule,
    FoundationModule,
    KnowledgeModule,
    VoiceModule,
  ],
  providers: [
    // Guard order matters: rate limit → authenticate → role → permission.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
