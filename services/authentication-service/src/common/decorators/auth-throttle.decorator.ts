import { Throttle } from '@nestjs/throttler';

const envInt = (key: string, fallback: number) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/**
 * Stricter rate limit for credential / OTP / reset endpoints
 * (THROTTLE_AUTH_LIMIT requests per THROTTLE_TTL_MS, per client IP).
 */
export const AuthThrottle = () =>
  Throttle({
    default: {
      limit: () => envInt('THROTTLE_AUTH_LIMIT', 10),
      ttl: () => envInt('THROTTLE_TTL_MS', 60_000),
    },
  });
