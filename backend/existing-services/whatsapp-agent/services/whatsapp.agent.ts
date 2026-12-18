export interface WhatsAppAgentRequest { operation: string; payload: unknown; }
export interface WhatsAppAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface WhatsAppAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class WhatsAppAgent {
  readonly name = "whatsapp-agent";
  readonly version = "v1";

  async execute(request: WhatsAppAgentRequest, context: WhatsAppAgentContext): Promise<WhatsAppAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: WhatsApp behavior is not implemented");
  }
}
