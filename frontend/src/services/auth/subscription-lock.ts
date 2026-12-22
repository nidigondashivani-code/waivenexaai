/**
 * Whether the organization the dashboard is showing is locked (its subscription is not usable), as
 * last reported by the API. The dashboard shell writes it; the route guard reads it before each
 * navigation, so a typed URL is redirected before the page's code even downloads.
 *
 * Memory only and false until known: a routing hint, never the security boundary (the API answers
 * 402 for premium calls).
 */
let locked = false;

export const isSubscriptionLocked = () => locked;

export function setSubscriptionLocked(value: boolean) {
  locked = value;
}
