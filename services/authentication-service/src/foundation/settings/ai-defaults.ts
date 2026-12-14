/**
 * Catalog of AI defaults the organization can store. These are *only stored defaults* that future AI
 * modules (agents, voice, WhatsApp…) inherit; the Foundation itself never calls a model.
 */
export const AI_MODELS = [
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', description: 'Balanced quality and speed. Recommended default.' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', description: 'Most capable, for complex reasoning.' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', description: 'Fastest and most economical.' },
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', description: 'Tuned for natural, conversational replies.' },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]['id'];
export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id) as AiModelId[];

export const AI_TONES = ['professional', 'friendly', 'concise', 'empathetic'] as const;
export type AiTone = (typeof AI_TONES)[number];

export const AI_LIMITS = {
  temperature: { min: 0, max: 1, step: 0.05 },
  maxOutputTokens: { min: 64, max: 32000 },
  dataRetentionDays: { min: 1, max: 3650 },
  systemPromptMaxLength: 8000,
  guardrailMaxLength: 300,
  guardrailsMax: 30,
  handoffMessageMaxLength: 500,
} as const;

export const DEFAULT_AI_SETTINGS = {
  aiDefaultModel: 'claude-sonnet-5-5' as string,
  aiTemperature: 0.4,
  aiMaxOutputTokens: 1024,
  aiResponseLanguage: 'en',
  aiTone: 'professional' as string,
  aiDataRetentionDays: 90,
  aiPiiRedaction: true,
  defaultSystemPrompt: '',
  promptGuardrails: [] as string[],
  handoffMessage: 'Let me connect you with a member of our team.',
};
export type AiSettingsFields = typeof DEFAULT_AI_SETTINGS;
export const AI_SETTING_KEYS = Object.keys(DEFAULT_AI_SETTINGS) as (keyof AiSettingsFields)[];
