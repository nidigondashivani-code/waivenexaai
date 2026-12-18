import { Module } from '@nestjs/common';
import { AiModule } from '../ai-core/ai.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { VoiceAiController } from './controllers/voice-ai.controller.js';
import { VoiceAgentsController } from './controllers/voice-agents.controller.js';
import { VoiceClonesController } from './controllers/voice-clones.controller.js';
import { VoiceLibraryController } from './controllers/voice-library.controller.js';
import { VoiceProfilesController } from './controllers/voice-profiles.controller.js';
import { VoiceProvidersController } from './controllers/voice-providers.controller.js';
import { VoiceSpeechController } from './controllers/voice-speech.controller.js';
import { BUILT_IN_PROVIDERS, VOICE_PROVIDER_FACTORIES, VoiceProviderRegistry } from './services/providers/voice-provider.registry.js';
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
import { VoiceGenerationsService } from './services/voice-generations.service.js';
import { VoiceGatewayModule } from './gateway/voice-gateway.module.js';
import { VoiceAgentsRepository } from './models/repositories/voice-agents.repository.js';
import { VoiceCallsRepository } from './models/repositories/voice-calls.repository.js';
import { VoiceCatalogRepository } from './models/repositories/voice-catalog.repository.js';
import { VoiceHistoryRepository } from './models/repositories/voice-history.repository.js';
import { VoiceOptionsRepository } from './models/repositories/voice-options.repository.js';
import { VoicePresetsRepository } from './models/repositories/voice-presets.repository.js';
import { VoiceReportsRepository } from './models/repositories/voice-reports.repository.js';
import { VoiceUsageRepository } from './models/repositories/voice-usage.repository.js';
import { VoiceClonesRepository } from './models/repositories/voice-clones.repository.js';
import { VoiceLibraryRepository } from './models/repositories/voice-library.repository.js';
import { VoiceProfilesRepository } from './models/repositories/voice-profiles.repository.js';
import { VoiceProvidersRepository } from './models/repositories/voice-providers.repository.js';
import { VoiceSpeechRepository } from './models/repositories/voice-speech.repository.js';

/** Data access: the only voice classes that talk to Prisma. */
const REPOSITORIES = [
  VoiceAgentsRepository,
  VoiceCallsRepository,
  VoiceCatalogRepository,
  VoiceClonesRepository,
  VoiceHistoryRepository,
  VoiceLibraryRepository,
  VoiceOptionsRepository,
  VoicePresetsRepository,
  VoiceProfilesRepository,
  VoiceProvidersRepository,
  VoiceReportsRepository,
  VoiceSpeechRepository,
  VoiceUsageRepository,
];

const CONTROLLERS = [VoiceHistoryController, VoiceOptionsController, VoiceCatalogController, VoicePresetsController, VoiceMetricsController, VoiceReportsController, VoiceAiController, VoiceProvidersController, VoiceLibraryController, VoiceSpeechController, VoiceClonesController, VoiceProfilesController, VoiceAgentsController];

/**
 * Voice Platform integration layer.
 *
 *   controllers → services (library, speech, clones, profiles, agents, usage) → repositories → Prisma
 *              → VoiceProviderManager → VoiceProvider (registry) → ElevenLabsProvider → ElevenLabs REST API
 *
 *   agent replies: VoiceAgentBrainService → LlmService (AiModule, Ollama) → reply → VoiceSpeechService
 *
 * Other modules use speech through the exported services (VoiceSpeechService, VoiceProviderManager),
 * never a vendor SDK or API. New vendors: implement VoiceProvider and add the factory to
 * VOICE_PROVIDER_FACTORIES.
 */
@Module({
  imports: [AiModule, SettingsModule, VoiceGatewayModule],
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
    VoiceGenerationsService,
    ...REPOSITORIES,
  ],
  exports: [VoiceProviderManager, VoiceSpeechService, VoiceLibraryService, VoiceUsageService],
})
export class VoiceModule {}
