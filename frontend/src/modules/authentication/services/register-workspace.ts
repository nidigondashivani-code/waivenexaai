import { seedOnboardingDraft } from "@/features/authentication/views/components/onboarding/draft";
import { authApi } from "@/services/api/auth";
import type { RegisterValues } from "../types";

/**
 * Creates the account. The sign-up API takes no organization: that is created by the setup wizard once
 * the email is verified, so the name is handed to the wizard, which opens with it filled in.
 * Returns the normalized email.
 */
export async function registerWorkspace({ organization, name, email, password }: RegisterValues): Promise<string> {
  const normalized = email.trim().toLowerCase();
  await authApi.register({ name: name.trim(), email: normalized, password });
  seedOnboardingDraft(organization.trim());
  return normalized;
}
