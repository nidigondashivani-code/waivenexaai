import { Module } from '@nestjs/common';
import { ApiKeyScopesService } from './services/api-key-scopes.service.js';
import { ApiKeysController } from './controllers/apikeys.controller.js';
import { ApiKeysRepository } from './models/repositories/apikeys.repository.js';
import { ApiKeysService } from './services/apikeys.service.js';

/**
 * Foundation › API keys. Organization service keys (this controller) and the key lifecycle shared
 * with personal access tokens (developer module). Authentication itself lives in ApiKeyAuthService
 * (FoundationCoreModule) because every route's guard needs it.
 */
@Module({
  controllers: [ApiKeysController],
  providers: [ApiKeysService, ApiKeysRepository, ApiKeyScopesService],
  exports: [ApiKeysService, ApiKeyScopesService],
})
export class ApiKeysModule {}
