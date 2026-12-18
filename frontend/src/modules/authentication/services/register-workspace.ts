import { authApi } from "@/services/api/auth";
import type { RegisterValues } from "../types";

/**
 * Starts a sign-up: the API validates everything again, keeps it as a pending registration and emails a
 * 4-digit code. Nothing can sign in until that code is verified; the organization is created afterwards
 * in the onboarding wizard. Returns the normalized email and the code's timers.
 */
export async function registerWorkspace({ name, email, password, confirmPassword }: RegisterValues) {
  const normalized = email.trim().toLowerCase();
  const result = await authApi.register({ name: name.trim(), email: normalized, password, confirmPassword, terms: true });
  return { email: normalized, otp: result.otp };
}
