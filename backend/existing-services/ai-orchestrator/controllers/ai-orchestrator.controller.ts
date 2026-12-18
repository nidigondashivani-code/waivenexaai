import type { AiOrchestratorService, OrchestratorContext, OrchestratorRequest } from "../services/ai-orchestrator.service";

export class AiOrchestratorController {
  constructor(private readonly service: AiOrchestratorService) {}

  execute(request: OrchestratorRequest, context: OrchestratorContext) {
    return this.service.execute(request, context);
  }
}
