/**
 * What each AI action costs, in credits. One place, so every module charges the same way:
 *   credits.charge({ organizationId, userId, feature: 'ai_chat' })
 */
export const CREDIT_FEATURES = {
  voice_call: { label: 'AI Voice Call', cost: 15, per: 1, unit: 'minute' },
  voice_generation: { label: 'Voice generation', cost: 1, per: 500, unit: 'characters' },
  speech_to_text: { label: 'Speech-to-text', cost: 2, per: 1, unit: 'request' },
  ai_chat: { label: 'AI chat', cost: 1, per: 1, unit: 'reply' },
  knowledge_search: { label: 'Knowledge search', cost: 1, per: 1, unit: 'search' },
  workflow_execution: { label: 'Workflow execution', cost: 2, per: 1, unit: 'run' },
  analytics_generation: { label: 'Analytics generation', cost: 1, per: 1, unit: 'report' },
} as const;

export type CreditFeature = keyof typeof CREDIT_FEATURES;
export const CREDIT_FEATURE_KEYS = Object.keys(CREDIT_FEATURES) as CreditFeature[];

/** ALLOCATION: plan credits for a period. USAGE: an AI action. PURCHASE: extra credits. EXPIRY: unused plan credits that lapsed. */
export const CREDIT_KINDS = ['ALLOCATION', 'USAGE', 'PURCHASE', 'EXPIRY', 'ADJUSTMENT'] as const;
export type CreditKind = (typeof CREDIT_KINDS)[number];

/** Credits for `units` of a feature (characters for speech, 1 for everything else). Never less than one charge. */
export function creditCost(feature: CreditFeature, units = 1): number {
  const { cost, per } = CREDIT_FEATURES[feature];
  return Math.max(1, Math.ceil(Math.max(units, 1) / per)) * cost;
}
