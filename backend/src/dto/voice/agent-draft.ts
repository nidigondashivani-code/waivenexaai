import { modelConfig } from '#app/services/ai/llm/voice-models.js';
import { z } from 'zod';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';

const label = z.string().trim().max(200);
const text = z.string().max(6000);
const id = z.uuid().nullable();
const language = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);
const draft = z.strictObject({
  name: label.min(2).max(100), description: text, role: label, businessCategory: label,
  template: z.enum(['receptionist', 'sales', 'support', 'recruiter', 'interviewer', 'appointments',
    'collections', 'reminders', 'healthcare', 'banking', 'custom']),
  departmentId: id, voiceProfileId: id, wizardStep: z.int().min(1).max(10),
  avatar: z.strictObject({ kind: z.enum(['initials', 'emoji']), value: label, color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
  personality: z.strictObject({
    preset: z.enum(['professional', 'friendly', 'sales', 'formal', 'technical', 'custom']),
    modelConfig: modelConfig.optional(), instructions: text, greeting: text, traits: z.array(label).max(50),
  }),
  languages: z.strictObject({ primary: language, secondary: z.array(language).max(100), autoDetect: z.boolean(), translation: z.boolean() }),
  knowledge: z.strictObject({
    sourceIds: z.array(z.uuid()).max(500), faqs: z.boolean(), documents: z.boolean(),
    policies: z.boolean(), websiteUrl: z.string().max(2048).nullable(),
  }),
  memory: z.strictObject({ conversation: z.boolean(), customer: z.boolean(), organization: z.boolean(), retentionDays: z.int().nonnegative() }),
  workflow: z.strictObject({
    workflowId: id, businessHoursOnly: z.boolean(), afterHours: z.enum(['voicemail', 'message', 'transfer', 'ai']),
    escalation: z.strictObject({ enabled: z.boolean(), negativeSentiment: z.boolean(), keywords: z.array(label).max(100), target: label }),
    transferRules: z.array(z.strictObject({ id: label, when: label, target: label,
      targetType: z.enum(['department', 'team', 'phone', 'agent']), warm: z.boolean() })).max(100),
    actions: z.array(label).max(100),
  }),
  deployment: z.strictObject({
    channels: z.array(z.enum(['website', 'phone', 'whatsapp', 'crm', 'slack', 'teams', 'api'])).max(7),
    phoneNumber: label.nullable(), websiteDomain: label.nullable(),
  }),
}).partial();

export function parseDraft(input: unknown, creating: boolean) {
  const parsed = draft.safeParse(input);
  if (!parsed.success || !Object.keys(parsed.data).length || (creating && !parsed.data.name)) {
    const field = parsed.success ? (creating ? 'name' : 'body') : parsed.error.issues[0]?.path.join('.');
    throw voiceError(400, 'VALIDATION_FAILED', 'Invalid agent field: ' + (field || 'body'));
  }
  return parsed.data;
}
