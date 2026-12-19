import { pathParam, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { AgentVoiceSettingsDto } from '#app/dto/voice/agent-voice.dto.js';
import { LibraryQueryDto } from '#app/dto/voice/library.dto.js';
import { SpeechDto } from '#app/dto/voice/speech.dto.js';
import { toVoiceHttpException } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceAgentBrainService } from '#app/services/voice/voice-agent-brain.service.js';
import { VoiceAgentVoiceService } from '#app/services/voice/voice-agent-voice.service.js';
import { VoiceLibraryService } from '#app/services/voice/voice-library.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { callerOf, requestSignal } from '#app/helpers/voice/http.js';

/**
 * The compact Voice AI API: generate speech, list voices, set an agent's voice settings, and check
 * the agent brain. Each call delegates to the same services as the full Voice Platform routes.
 * Cloning is `POST voice/clone` (VoiceClonesController); agent replies are `POST voice/agents/:agentId/respond`.
 */
export class VoiceAiController {
  constructor(
    private readonly speech: VoiceSpeechService,
    private readonly library: VoiceLibraryService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly brain: VoiceAgentBrainService,
  ) {}

  /** Text to speech as JSON: { audioUrl (data URL), duration (s), voiceId, … }. Give voiceId, profileId or agentId, and optionally language */
  generate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<SpeechDto>(req);
    return reply(res, 200, await this.speech.generate(callerOf(organizationId), dto, requestSignal(req, res)));
  };

  /** Available voices, with the filters of GET voice/library in the body (search, providerKey, language, gender, category, page, pageSize …) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedBody<LibraryQueryDto>(req);
    try {
      return reply(res, 200, await this.library.list(organizationId, callerOf(organizationId).userId, q));
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  };

  /** Set an agent's voice and its stability, similarity boost, style and speed; returns the agent_voice_settings row */
  settings = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<AgentVoiceSettingsDto>(req);
    return reply(res, 200, await this.agents.applySettings(callerOf(organizationId), dto));
  };

  /** Agent brain status: language model provider, model, and whether it is installed and reachable */
  brainStatus = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.brain.status());
  };
}
