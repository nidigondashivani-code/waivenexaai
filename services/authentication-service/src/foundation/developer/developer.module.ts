import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../apikeys/apikeys.module.js';
import { DeveloperController } from './developer.controller.js';
import { DeveloperRepository } from './developer.repository.js';
import { DeveloperService } from './developer.service.js';

/** Foundation › Developer portal: overview, OAuth apps, personal access tokens and API request logs. */
@Module({
  imports: [ApiKeysModule],
  controllers: [DeveloperController],
  providers: [DeveloperService, DeveloperRepository],
})
export class DeveloperModule {}
