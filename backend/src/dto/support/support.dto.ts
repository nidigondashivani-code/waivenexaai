import { z } from 'zod';
import { BadRequestException } from '#app/utils/http-exceptions.js';

export const sensitive = /(?:\b(?:pass(?:word|code)|otp|cvv|pin|api[_ -]?key|secret|token)\s*(?:is\s+(?!(?:invalid|incorrect|wrong|not|missing|expired|blocked|reset|forgotten)\b)|=|:)\s*\S+|bearer\s+\S+|(?:sk|ghp|wnk)[_-][\w-]{8,}|\b(?:\d[ -]?){6,19}\b|\b(?:otp|pin|code)\s*\d{4}\b|-----BEGIN .*KEY)/i;
const text = (max:number) => z.string().trim().min(1).max(max)
  .refine(s => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s) && !sensitive.test(s));
export const chatDto = z.strictObject({
  message: text(1200),
  currency:z.string().regex(/^[A-Z]{3}$/).optional(),
  language: z.enum(['auto','en','hi','mr','te','hinglish']).default('auto'),
  context: z.string().max(48000).optional(),
});
export const ticketDto = z.strictObject({
  name: text(100), email: z.email().max(254),
  category: z.enum(['Account','Billing','Voice','Knowledge','Integrations','Other']),
  subject: text(140), description: text(3000), priority: z.enum(['Low','Normal','High','Urgent']),
  confirmed: z.literal('yes'), requestId: z.uuid(),
});
export const updateDto = z.strictObject({status:z.enum(['OPEN','IN_PROGRESS','RESOLVED'])});
export type ChatInput = z.infer<typeof chatDto>;
export type TicketInput = z.infer<typeof ticketDto>;
export function parse<T>(schema:z.ZodType<T>, value:unknown):T {
  const result=schema.safeParse(value);
  if(!result.success) throw new BadRequestException('Check the fields and remove passwords, codes, card numbers or keys.');
  return result.data;
}
