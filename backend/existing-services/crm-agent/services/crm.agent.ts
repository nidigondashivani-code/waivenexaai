export interface CrmAgentRequest { operation: string; payload: unknown; }
export interface CrmAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface CrmAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class CrmAgent {
  readonly name = "crm-agent";
  readonly version = "v1";

  async execute(request: CrmAgentRequest, context: CrmAgentContext): Promise<CrmAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: CRM behavior is not implemented");
  }
}
