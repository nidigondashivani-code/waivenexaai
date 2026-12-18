export interface RagAgentRequest { operation: string; payload: unknown; }
export interface RagAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface RagAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class RagAgent {
  readonly name = "rag-agent";
  readonly version = "v1";

  async execute(request: RagAgentRequest, context: RagAgentContext): Promise<RagAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: retrieval behavior is not implemented");
  }
}
