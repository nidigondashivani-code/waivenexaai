import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { SettingsModule } from '../foundation/settings/settings.module.js';
import { VoiceAiController } from './controllers/voice-ai.controller.js';
import { VoiceAgentsController } from './controllers/voice-agents.controller.js';
import { VoiceClonesController } from './controllers/voice-clones.controller.js';
import { VoiceLibraryController } from './controllers/voice-library.controller.js';
import { VoiceProfilesController } from './controllers/voice-profiles.controller.js';
import { VoiceProvidersController } from './controllers/voice-providers.controller.js';
import { VoiceSpeechController } from './controllers/voice-speech.controller.js';
import { BUILT_IN_PROVIDERS, VOICE_PROVIDER_FACTORIES, VoiceProviderRegistry } from './providers/voice-provider.registry.js';
import { VoiceCatalogController } from './controllers/voice-catalog.controller.js';
import { VoiceCatalogService } from './services/voice-catalog.service.js';
import { VoiceOptionsController } from './controllers/voice-options.controller.js';
import { VoiceOptionsService } from './services/voice-options.service.js';
import { VoiceHistoryController } from './controllers/voice-history.controller.js';
import { VoiceHistoryService } from './services/voice-history.service.js';
import { VoicePresetsController } from './controllers/voice-presets.controller.js';
import { VoicePresetsService } from './services/voice-presets.service.js';
import { VoiceMetricsController } from './controllers/voice-metrics.controller.js';
import { VoiceMetricsService } from './services/voice-metrics.service.js';
import { VoiceReportsController } from './controllers/voice-reports.controller.js';
import { VoiceCallsService } from './services/voice-calls.service.js';
import { VoiceDashboardService } from './services/voice-dashboard.service.js';
import { AgentDraftsService } from './services/agent-drafts.service.js';
import { VoiceAgentBrainService } from './services/voice-agent-brain.service.js';
import { VoiceAgentVoiceService } from './services/voice-agent-voice.service.js';
import { VoiceAudioStorage } from './services/voice-audio-storage.service.js';
import { VoiceClonesService } from './services/voice-clones.service.js';
import { VoiceLibraryService } from './services/voice-library.service.js';
import { VoiceProfilesService } from './services/voice-profiles.service.js';
import { VoiceProviderManager } from './services/voice-provider-manager.service.js';
import { VoiceProvidersService } from './services/voice-providers.service.js';
import { VoiceSpeechService } from './services/voice-speech.service.js';
import { VoiceUsageService } from './services/voice-usage.service.js';

const CONTROLLERS = [VoiceHistoryController, VoiceOptionsController, VoiceCatalogController, VoicePresetsController, VoiceMetricsController, VoiceReportsController, VoiceAiController, VoiceProvidersController, VoiceLibraryController, VoiceSpeechController, VoiceClonesController, VoiceProfilesController, VoiceAgentsController];

/**
 * Voice Platform integration layer.
 *
 *   controllers → services (library, speech, clones, profiles, agents, usage)
 *              → VoiceProviderManager → VoiceProvider (registry) → ElevenLabsProvider → ElevenLabs REST API
 *
 *   agent replies: VoiceAgentBrainService → LlmService (AiModule, Ollama) → reply → VoiceSpeechService
 *
 * Other modules use speech through the exported services (VoiceSpeechService, VoiceProviderManager),
 * never a vendor SDK or API. New vendors: implement VoiceProvider and add the factory to
 * VOICE_PROVIDER_FACTORIES.
 */
@Module({
  imports: [AiModule, SettingsModule],
  controllers: CONTROLLERS,
  providers: [
    { provide: VOICE_PROVIDER_FACTORIES, useValue: BUILT_IN_PROVIDERS },
    VoiceProviderRegistry,
    VoiceProviderManager,
    VoiceAudioStorage,
    VoiceUsageService,
    VoiceLibraryService,
    VoiceProvidersService,
    VoiceSpeechService,
    VoiceClonesService,
    VoiceProfilesService,
    VoiceAgentVoiceService,
    AgentDraftsService,
    VoiceCallsService,
    VoiceMetricsService,
    VoicePresetsService,
    VoiceHistoryService,
    VoiceOptionsService,
    VoiceCatalogService,
    VoiceDashboardService,
    VoiceAgentBrainService,
  ],
  exports: [VoiceProviderManager, VoiceSpeechService, VoiceLibraryService, VoiceUsageService],
})
export class VoiceModule {}
