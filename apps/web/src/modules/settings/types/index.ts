/** AI defaults (mirror services/authentication-service/src/foundation/settings). Stored only; no model is called. */

export interface AiModelOption {
  id: string;
  name: string;
  description: string;
}

export interface AiSettingsOptions {
  models: AiModelOption[];
  tones: string[];
  limits: {
    temperature: { min: number; max: number; step: number };
    maxOutputTokens: { min: number; max: number };
    dataRetentionDays: { min: number; max: number };
    systemPromptMaxLength: number;
    guardrailMaxLength: number;
    guardrailsMax: number;
    handoffMessageMaxLength: number;
  };
  defaults: Omit<AiSettings, "organizationId" | "updatedAt">;
}

export interface AiSettings {
  organizationId: string;
  aiDefaultModel: string;
  aiTemperature: number;
  aiMaxOutputTokens: number;
  aiResponseLanguage: string;
  aiTone: string;
  aiDataRetentionDays: number;
  aiPiiRedaction: boolean;
  defaultSystemPrompt: string;
  promptGuardrails: string[];
  handoffMessage: string;
  updatedAt: string | null;
}

export type AiSettingsInput = Partial<Omit<AiSettings, "organizationId" | "updatedAt">>;
