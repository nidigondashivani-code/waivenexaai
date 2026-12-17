import { Module } from '@nestjs/common';
import { ApiKeysModule } from './apikeys/apikeys.module.js';
import { DeveloperController } from './controllers/developer.controller.js';
import { DeveloperRepository } from './models/repositories/developer.repository.js';
import { DeveloperService } from './services/developer.service.js';

/** Foundation › Developer portal: overview, OAuth apps, personal access tokens and API request logs. */
@Module({
  imports: [ApiKeysModule],
  controllers: [DeveloperController],
  providers: [DeveloperService, DeveloperRepository],
})
export class DeveloperModule {}
