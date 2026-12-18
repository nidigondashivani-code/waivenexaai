export interface CampaignAgentRequest { operation: string; payload: unknown; }
export interface CampaignAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface CampaignAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class CampaignAgent {
  readonly name = "campaign-agent";
  readonly version = "v1";

  async execute(request: CampaignAgentRequest, context: CampaignAgentContext): Promise<CampaignAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: campaign behavior is not implemented");
  }
}
