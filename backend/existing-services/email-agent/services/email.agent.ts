export interface EmailAgentRequest { operation: string; payload: unknown; }
export interface EmailAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface EmailAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class EmailAgent {
  readonly name = "email-agent";
  readonly version = "v1";

  async execute(request: EmailAgentRequest, context: EmailAgentContext): Promise<EmailAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: email behavior is not implemented");
  }
}
