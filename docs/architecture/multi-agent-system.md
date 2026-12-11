# WaveNexa AI Multi-Agent Architecture

## 1. Architecture Diagram

```text
                         ┌──────────────────────────┐
                         │       API Gateway        │
                         └────────────┬─────────────┘
                                      │
                                      ▼
                         ┌──────────────────────────┐
                         │      AI Orchestrator      │
                         │ intent • routing • state  │
                         └───────┬──────────┬────────┘
                                 │          │
                     synchronous API       │ Event Bus
                                 │          │
        ┌────────────────────────┼──────────┼────────────────────────┐
        │                        │          │                        │
        ▼                        ▼          ▼                        ▼
   Voice Agent              RAG Agent   CRM Agent              WhatsApp Agent
        │                        │          │                        │
        ├──────────────┬─────────┼──────────┼──────────────┬─────────┤
        ▼              ▼         ▼          ▼              ▼         ▼
  Translation      Workflow  Campaign   Email Agent  Analytics  Notification
     Agent          Agent      Agent                   Agent       Agent
        │              │         │          │              │         │
        └──────────────┴─────────┴──────────┴──────────────┴─────────┘
                                      │
                                      ▼
                         ┌──────────────────────────┐
                         │      Supervisor Agent     │
                         │ health • retry • audit    │
                         └──────────────────────────┘
```

Every agent is an independently deployable bounded context. Agents own their application use cases and adapters, and communicate through versioned APIs and integration events. No agent imports another agent's internal implementation.

## 2. Folder Structure

```text
services/
├── ai-orchestrator/
├── voice-agent/
├── rag-agent/
├── crm-agent/
├── whatsapp-agent/
├── email-agent/
├── analytics-agent/
├── translation-agent/
├── workflow-agent/
├── campaign-agent/
├── notification-agent/
└── supervisor-agent/
```

Each service contains the same Clean Architecture boundary:

```text
<agent>/
├── controllers/       # HTTP, webhook, and internal API adapters
├── services/          # Application use cases and orchestration
├── prompts/           # Versioned prompt definitions and policies
├── tools/             # Provider, MCP, and external tool adapters
├── memory/            # Agent memory ports and persistence adapters
├── functions/         # Structured model functions and schemas
├── models/            # LLM/provider model policies
├── events/            # Published and consumed integration events
├── interfaces/        # Ports, contracts, and dependency abstractions
├── config/            # Typed service configuration
├── utils/             # Pure local utilities
├── dto/               # Transport and message DTOs
└── tests/             # Unit, integration, contract, and evaluation tests
```

## 3. Agent Responsibilities

| Agent | Responsibilities | Primary inputs | Primary outputs |
|---|---|---|---|
| Voice Agent | Phone conversations, STT, TTS, recording, live sessions, intent detection, transfer, voice cloning | Call started, audio stream, user intent | Transcript, response audio, call completed, transfer requested |
| RAG Agent | Upload, OCR, chunking, embeddings, vector search, retrieval, re-ranking, answer generation, versioning, collections | Document uploaded, knowledge query | Embedding complete, context retrieved, knowledge updated |
| CRM Agent | Leads, contacts, deals, pipeline, tasks, notes, timeline | CRM commands, extracted entities | Lead created, contact updated, deal stage changed |
| WhatsApp Agent | Messages, templates, media, auto replies, AI conversations, business numbers | Inbound message, campaign command | Message sent, reply generated, delivery status |
| Email Agent | AI replies, templates, campaign email, follow-ups | Email received, campaign command | Draft generated, email sent, follow-up scheduled |
| Analytics Agent | KPIs, dashboards, reports, revenue, conversion, sentiment, call analytics | Domain events and reporting queries | Metric calculated, report generated |
| Translation Agent | Language detection, transcript translation, voice translation, multilingual response | Audio, transcript, translation request | Language detected, transcript translated |
| Workflow Agent | Automation execution, triggers, conditions, API calls | Domain event, workflow command | Workflow started, action requested, workflow completed |
| Campaign Agent | Voice, WhatsApp, email campaigns, scheduling | Campaign command, audience segment | Campaign scheduled, recipient action requested |
| Notification Agent | Email, SMS, WhatsApp, push, in-app notifications | Notification command | Notification sent, delivery failed |
| Supervisor Agent | Health, logging, retries, error recovery, performance, agent monitoring | Agent heartbeat, failure, metrics | Retry requested, incident opened, health status |

## 4. Orchestrator Responsibilities

The AI Orchestrator is the coordination boundary, not a business-domain owner. It:

- Receives a normalized user request from the API Gateway.
- Classifies intent and selects one or more agents.
- Creates a correlation ID and tenant-scoped execution context.
- Invokes agent commands through stable interfaces.
- Coordinates multi-agent workflows using events and deadlines.
- Handles timeouts, idempotency, partial failure, and compensating actions.
- Returns a normalized response or an asynchronous execution status.

The orchestrator must not access agent repositories, prompts, databases, or private models directly.

## 5. Communication Flow

### Synchronous request

```text
Client request
  → API Gateway
  → AI Orchestrator
  → Agent command API
  → Agent application service
  → Agent response DTO
  → Orchestrator response
```

### Asynchronous request

```text
Agent command
  → Event Bus
  → Consumer agent(s)
  → Event Bus
  → Orchestrator execution state
  → Client status / webhook / notification
```

### Example: inbound voice call

```text
CallStarted
  → Voice Agent
  → Translation Agent (when language != default)
  → RAG Agent (when knowledge lookup is required)
  → CRM Agent (when lead/contact mutation is required)
  → Notification Agent (when follow-up is required)
  → Analytics Agent
  → Supervisor Agent observes every step
```

## 6. Event Flow

All events are tenant-scoped, versioned, immutable envelopes.

```text
User uploads PDF
  → DocumentUploaded.v1
  → RAG Agent OCR/chunk/embed pipeline
  → EmbeddingCompleted.v1
  → KnowledgeUpdated.v1
  → Voice Agent invalidates retrieval cache
  → Analytics Agent records ingestion metrics
  → Supervisor Agent records pipeline health
```

### Event envelope

```text
EventEnvelope<TPayload>
├── eventId
├── eventName
├── version
├── occurredAt
├── tenantId
├── organizationId
├── correlationId
├── causationId
├── producer
├── schemaVersion
└── payload
```

### Core event names

```text
DocumentUploaded.v1
OcrCompleted.v1
EmbeddingCompleted.v1
KnowledgeUpdated.v1
CallStarted.v1
TranscriptUpdated.v1
CallCompleted.v1
IntentDetected.v1
LeadCreated.v1
ContactUpdated.v1
MessageReceived.v1
MessageSent.v1
EmailDraftGenerated.v1
TranslationCompleted.v1
WorkflowStarted.v1
WorkflowCompleted.v1
CampaignScheduled.v1
NotificationSent.v1
AgentHealthChanged.v1
AgentExecutionFailed.v1
RetryRequested.v1
```

## 7. Boilerplate Classes

These classes define boundaries only. They intentionally contain no business logic.

```ts
export abstract class BaseAgent {
  abstract readonly name: string;
  abstract readonly version: string;

  abstract execute<TCommand, TResult>(
    command: TCommand,
    context: AgentExecutionContext,
  ): Promise<TResult>;
}

export class AgentController {
  constructor(private readonly agent: BaseAgent) {}

  async execute(command: unknown, context: AgentExecutionContext) {
    return this.agent.execute(command, context);
  }
}

export class AgentExecutionService {
  constructor(
    private readonly eventBus: EventBus,
    private readonly agentRegistry: AgentRegistry,
  ) {}

  async dispatch(request: AgentRequest): Promise<AgentResponse> {
    throw new Error("Architecture boilerplate: dispatch not implemented");
  }
}

export class EventBusAdapter implements EventBus {
  async publish<T>(event: EventEnvelope<T>): Promise<void> {
    throw new Error("Architecture boilerplate: event publishing not implemented");
  }

  async subscribe<T>(eventName: string, handler: EventHandler<T>): Promise<void> {
    throw new Error("Architecture boilerplate: subscription not implemented");
  }
}

export class SupervisorService {
  async recordFailure(failure: AgentFailure): Promise<void> {
    throw new Error("Architecture boilerplate: recovery policy not implemented");
  }

  async requestRetry(executionId: string): Promise<void> {
    throw new Error("Architecture boilerplate: retry policy not implemented");
  }
}
```

## 8. Interface Definitions

```ts
export interface AgentExecutionContext {
  tenantId: string;
  organizationId: string;
  userId?: string;
  correlationId: string;
  causationId?: string;
  idempotencyKey?: string;
  deadline?: string;
}

export interface AgentRequest<TPayload = unknown> {
  agentName: string;
  operation: string;
  payload: TPayload;
  context: AgentExecutionContext;
}

export interface AgentResponse<TPayload = unknown> {
  executionId: string;
  status: "accepted" | "completed" | "failed";
  payload?: TPayload;
  error?: AgentError;
}

export interface AgentRegistry {
  resolve(agentName: string): BaseAgent;
  list(): readonly string[];
}

export interface EventBus {
  publish<TPayload>(event: EventEnvelope<TPayload>): Promise<void>;
  subscribe<TPayload>(eventName: string, handler: EventHandler<TPayload>): Promise<void>;
}

export type EventHandler<TPayload> = (
  event: EventEnvelope<TPayload>,
) => Promise<void>;

export interface EventEnvelope<TPayload> {
  eventId: string;
  eventName: string;
  version: number;
  occurredAt: string;
  tenantId: string;
  organizationId: string;
  correlationId: string;
  causationId?: string;
  producer: string;
  schemaVersion: string;
  payload: TPayload;
}

export interface AgentFailure {
  executionId: string;
  agentName: string;
  operation: string;
  errorCode: string;
  retryable: boolean;
  context: AgentExecutionContext;
}

export interface AgentError {
  code: string;
  message: string;
  retryable: boolean;
}
```

## 9. Multi-Tenant and Isolation Rules

- Every request, event, memory record, and external API call carries `tenantId` and `organizationId`.
- Agents must enforce tenant context at the application boundary before executing commands.
- Agent repositories must never accept an unscoped query.
- Prompt, model, tool, rate-limit, and knowledge configuration is resolved per tenant.
- Secrets and provider credentials are loaded through the configuration boundary, never from DTOs.
- Events are partitioned by tenant and ordered by aggregate or execution ID where required.
- Retries are idempotent and use the original correlation and causation IDs.

## 10. Deployment Boundary

Each folder under `services/` is an independently deployable NestJS service with its own:

```text
service/
├── Dockerfile
├── package.json
├── tsconfig.json
├── src/
└── tests/
```

The current workspace contains the architecture folders and `.gitkeep` markers only. Business logic, provider integrations, persistence implementations, and production event-bus wiring remain intentionally unimplemented.
