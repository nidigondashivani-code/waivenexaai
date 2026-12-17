import { Injectable } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { generationView, type GenerationRow } from '../utils/views.js';
import { VoiceAudioStorage } from './voice-audio-storage.service.js';
import { VoiceUsageService } from './voice-usage.service.js';

/** Generated audio records (metadata from usage metering) and their stored audio. */
@Injectable()
export class VoiceGenerationsService {
  constructor(
    private readonly usage: VoiceUsageService,
    private readonly storage: VoiceAudioStorage,
  ) {}

  private async find(organizationId: string, id: string): Promise<GenerationRow> {
    const g = await this.usage.find(organizationId, id);
    if (!g) throw voiceError(404, 'VOICE_GENERATION_NOT_FOUND', 'Generation not found.');
    return g;
  }

  async get(organizationId: string, id: string) {
    return generationView(await this.find(organizationId, id));
  }

  /** The stored audio of a generation, with what the response needs to describe it. */
  async audio(organizationId: string, id: string): Promise<{ body: Readable; generation: GenerationRow }> {
    const g = await this.find(organizationId, id);
    const body = g.storageKey ? await this.storage.get(g.storageKey) : null;
    if (!body) throw voiceError(404, 'VOICE_AUDIO_NOT_STORED', 'The audio of this generation was not kept (VOICE_AUDIO_STORAGE).');
    return { body, generation: g };
  }
}
