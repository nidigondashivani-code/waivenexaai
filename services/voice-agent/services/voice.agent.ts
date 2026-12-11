export interface VoiceAgentRequest { operation: string; payload: unknown; }
export interface VoiceAgentContext { tenantId: string; organizationId: string; correlationId: string; }
export interface VoiceAgentResult { executionId: string; status: "accepted" | "completed" | "failed"; payload?: unknown; }

export class VoiceAgent {
  readonly name = "voice-agent";
  readonly version = "v1";

  async execute(request: VoiceAgentRequest, context: VoiceAgentContext): Promise<VoiceAgentResult> {
    void request; void context;
    throw new Error("Boilerplate only: voice behavior is not implemented");
  }
}
