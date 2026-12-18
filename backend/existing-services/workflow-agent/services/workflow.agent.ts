export interface WorkflowAgentRequest { operation: string; payload: unknown; }
export interface WorkflowAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface WorkflowAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class WorkflowAgent {
  readonly name = "workflow-agent";
  readonly version = "v1";

  async execute(request: WorkflowAgentRequest, context: WorkflowAgentContext): Promise<WorkflowAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: workflow behavior is not implemented");
  }
}
