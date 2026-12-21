import { planLimits } from '#app/constants/billing/plans.js';
import type { CreditsRepository } from '#app/repositories/billing/credits.repository.js';

/** Credit wallets: one per organization, opened with the monthly AI credits of its plan. */
export class CreditService {
  constructor(private readonly credits: CreditsRepository) {}

  /** Opens the organization's wallet. Unknown plan keys get the Free allowance; unlimited plans start at 0. */
  initializeOrganization(organizationId: string, planKey: string) {
    return this.credits.ensureWallet(organizationId, planLimits(planKey).aiCredits ?? 0);
  }
}
