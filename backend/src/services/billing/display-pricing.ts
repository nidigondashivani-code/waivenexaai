import { z } from 'zod';
import { PLANS } from '#app/constants/billing/plans.js';

const codes = ['INR','USD','EUR','GBP','AED','CAD','AUD','SGD','JPY','SAR'] as const;
const currency = z.enum(codes);
const plans = [...PLANS.filter(p => p.id !== 'free').map(p => p.id), 'marketing-starter','marketing-growth'];
export const pricingSchema = z.strictObject({
  version: z.number().int().nonnegative(),
  base: currency,
  enabled: z.array(currency).min(1).max(codes.length),
  prices: z.record(z.string(), z.number().positive().max(1e9))
}).refine(({base,enabled,prices}) => enabled.includes(base) && new Set(enabled).size === enabled.length &&
  Object.entries(prices).every(([key,value]) => {
    const [code,plan,cycle,...extra] = key.split('.');
    return !extra.length && currency.safeParse(code).success && plans.includes(plan ?? '') &&
      (cycle === 'monthly' || cycle === 'yearly') && Number(value.toFixed(code === 'JPY' ? 0 : 2)) === value;
  }));

export const catalog = Object.fromEntries(PLANS.map(p => [p.id,p.prices]));
const response = z.object({
  base_code: z.literal('USD'),
  time_last_update_unix: z.number().int().positive(),
  rates: z.record(currency,z.number().positive())
});
type Rates = { updated: number; rates: Record<string,number> };
let cached: Rates | undefined;
let pending: Promise<void> | undefined;
let refresh = 0;

async function load() {
  const res = await fetch('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(4500)});
  if (!res.ok) throw new Error('Rate provider unavailable');
  const raw = await res.json() as {rates: Record<string,number>};
  const data = response.parse({...raw,rates:Object.fromEntries(codes.map(c => [c,raw.rates[c]]))});
  const updated = data.time_last_update_unix * 1000;
  if (updated > Date.now()+60000 || data.rates.USD !== 1) throw new Error('Invalid exchange rates');
  cached = {updated,rates:data.rates};
  refresh = Date.now()+3600000;
}

export async function exchangeRates() {
  if (Date.now() >= refresh) {
    pending ??= load().catch(() => { refresh = Date.now()+60000; }).finally(() => { pending = undefined; });
    await pending;
  }
  return cached && Date.now()-cached.updated < 72*3600000 ? cached : null;
}
