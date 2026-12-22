import { TRIAL_PLAN_ID } from '#app/constants/billing/plans.js';

/** The subscription states shown to customers. The database keeps the older names for three of them. */
export type SubscriptionState = 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'PAUSED' | 'PAYMENT_FAILED';

export const TRIAL_EXPIRED_MESSAGE = 'Your free trial has expired. Upgrade your plan.';
export const INSUFFICIENT_CREDITS_MESSAGE = 'You have exhausted your AI credits. Please renew or upgrade your subscription.';
export const SUBSCRIPTION_REQUIRED_MESSAGE = 'This feature requires an active subscription. Please upgrade your plan.';

export interface SubscriptionLike {
  planKey: string;
  status: string;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date;
}

export interface SubscriptionAccess {
  state: SubscriptionState;
  /** False when premium features are switched off (expired or paused) */
  usable: boolean;
  code?: 'TRIAL_EXPIRED' | 'SUBSCRIPTION_EXPIRED' | 'SUBSCRIPTION_PAUSED';
  message?: string;
}

/**
 * What the subscription allows right now. A trial whose end date has passed counts as expired even
 * before the scheduler has marked it, so access ends at the exact time and never a run later.
 */
export function subscriptionAccess(sub: SubscriptionLike | null, now = new Date()): SubscriptionAccess {
  if (!sub) return { state: 'TRIAL', usable: true };
  const trial = sub.planKey === TRIAL_PLAN_ID;
  const expired = (): SubscriptionAccess =>
    trial
      ? { state: 'EXPIRED', usable: false, code: 'TRIAL_EXPIRED', message: TRIAL_EXPIRED_MESSAGE }
      : { state: 'EXPIRED', usable: false, code: 'SUBSCRIPTION_EXPIRED', message: 'Your subscription has expired. Upgrade your plan.' };
  switch (sub.status) {
    case 'EXPIRED':
      return expired();
    case 'TRIALING':
      return (sub.trialEndsAt ?? sub.currentPeriodEnd).getTime() <= now.getTime() ? expired() : { state: 'TRIAL', usable: true };
    case 'PAUSED':
      return { state: 'PAUSED', usable: false, code: 'SUBSCRIPTION_PAUSED', message: 'Your subscription is paused. Resume it to continue.' };
    case 'CANCELED':
      return sub.currentPeriodEnd.getTime() <= now.getTime() ? expired() : { state: 'CANCELLED', usable: true };
    case 'PAST_DUE':
      return { state: 'PAYMENT_FAILED', usable: true };
    default:
      return { state: 'ACTIVE', usable: true };
  }
}

/** Whole days left of the trial, rounded up (0 once it is over, null when not on a trial). */
export function trialDaysLeft(sub: SubscriptionLike | null, now = new Date()): number | null {
  if (!sub || sub.status !== 'TRIALING' || !sub.trialEndsAt) return sub?.status === 'EXPIRED' && sub.planKey === TRIAL_PLAN_ID ? 0 : null;
  return Math.max(0, Math.ceil((sub.trialEndsAt.getTime() - now.getTime()) / 86_400_000));
}
