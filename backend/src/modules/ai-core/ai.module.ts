import { Module } from '@nestjs/common';
import { LlmService } from './services/llm/llm.service.js';

/**
 * AI services shared by the platform's agents. Today: the language model (LlmService) that writes
 * agents' replies. Voice, WhatsApp and email agents import this module; none calls a model directly.
 */
@Module({
  providers: [LlmService],
  exports: [LlmService],
})
export class AiModule {}
