import { Module } from '@nestjs/common';
import { ApiKeysController } from './apikeys.controller.js';
import { ApiKeysRepository } from './apikeys.repository.js';
import { ApiKeysService } from './apikeys.service.js';

/**
 * Foundation › API keys. Organization service keys (this controller) and the key lifecycle shared
 * with personal access tokens (developer module). Authentication itself lives in ApiKeyAuthService
 * (FoundationCoreModule) because every route's guard needs it.
 */
@Module({
  controllers: [ApiKeysController],
  providers: [ApiKeysService, ApiKeysRepository],
  exports: [ApiKeysService],
})
export class ApiKeysModule {}
