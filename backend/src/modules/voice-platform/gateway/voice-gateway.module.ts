import { Module } from '@nestjs/common';
import { VoiceGatewayController } from './controllers/voice-gateway.controller.js';
import { GatewayEnv } from './services/providers/gateway-env.provider.js';
import { GatewayProviderRegistry } from './services/providers/gateway-provider.registry.js';
import { VoiceGatewayService } from './services/voice-gateway.service.js';

/**
 * Stateless voice gateway (`/voice/gateway/:providerKey/*`): runs a provider adapter with
 * credentials the caller forwards. No database access.
 */
@Module({
  controllers: [VoiceGatewayController],
  providers: [VoiceGatewayService, GatewayProviderRegistry, GatewayEnv],
})
export class VoiceGatewayModule {}
