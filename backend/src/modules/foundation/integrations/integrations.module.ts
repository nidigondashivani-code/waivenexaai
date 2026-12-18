import { Module } from '@nestjs/common';
import { IntegrationsController, IntegrationsOAuthCallbackController } from './controllers/integrations.controller.js';
import { IntegrationsRepository } from './models/repositories/integrations.repository.js';
import { IntegrationsService } from './services/integrations.service.js';

/**
 * Foundation › Integrations. Provider catalog in code (integration-catalog.ts), one encrypted
 * connection per organization and provider. Business modules read a connection's credentials
 * through IntegrationsService rather than storing their own.
 */
@Module({
  controllers: [IntegrationsController, IntegrationsOAuthCallbackController],
  providers: [IntegrationsService, IntegrationsRepository],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
