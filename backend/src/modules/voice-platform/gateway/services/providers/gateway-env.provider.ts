import { Injectable } from '@nestjs/common';
import { AppConfigService } from '#config/app-config.service.js';
import { GATEWAY_ENV_KEYS } from '#modules/voice-platform/gateway/models/constants/voice-gateway.constants.js';

/** The configuration the voice gateway reads; the only place it touches the environment. */
@Injectable()
export class GatewayEnv {
  constructor(private readonly config: AppConfigService) {}

  get production(): boolean {
    return this.config.isProduction;
  }

  /** `VOICE_GATEWAY_ENABLED=false` turns the gateway off in production. */
  get disabled(): boolean {
    return this.production && this.config.optional('VOICE_GATEWAY_ENABLED') === 'false';
  }

  /** Development convenience only: production always forwards tenant keys, so this is null there. */
  fallbackApiKey(providerKey: string): string | null {
    if (this.production) return null;
    const name = GATEWAY_ENV_KEYS[providerKey as keyof typeof GATEWAY_ENV_KEYS];
    return (name && this.config.optional(name)) || null;
  }
}
