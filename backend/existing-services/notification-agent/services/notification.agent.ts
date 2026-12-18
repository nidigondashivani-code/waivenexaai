export interface NotificationAgentRequest { operation: string; payload: unknown; }
export interface NotificationAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface NotificationAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class NotificationAgent {
  readonly name = "notification-agent";
  readonly version = "v1";

  async execute(request: NotificationAgentRequest, context: NotificationAgentContext): Promise<NotificationAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: notification behavior is not implemented");
  }
}
