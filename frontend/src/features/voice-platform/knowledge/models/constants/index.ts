/** Knowledge source definitions shared by the UI and the mock API (plain data). */
import type { KnowledgeSourceType } from "@/features/voice-platform/shared/models/types";

export interface KnowledgeField {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  kind: "url" | "text" | "list";
  hint?: string;
}

/**
 * Type-specific configuration. Never secrets: credentials for databases and APIs are configured by
 * an admin in the integration itself, not pasted here.
 */
export const KNOWLEDGE_TYPE_SPECS: Record<KnowledgeSourceType, { noun: [string, string]; description: string; fields: KnowledgeField[] }> = {
  knowledge_base: {
    noun: ["article", "articles"],
    description: "A help center or wiki the agent can search.",
    fields: [{ key: "url", label: "Help center URL", placeholder: "https://help.example.com", required: true, kind: "url" }],
  },
  document: {
    noun: ["document", "documents"],
    description: "PDFs, Word and Markdown files.",
    fields: [
      { key: "documents", label: "Documents", placeholder: "Product guide.pdf, Pricing.md", required: true, kind: "list", hint: "Comma-separated file names." },
      { key: "folder", label: "Folder", placeholder: "Product / Docs", required: false, kind: "text" },
    ],
  },
  faq: {
    noun: ["FAQ", "FAQs"],
    description: "Approved question and answer pairs.",
    fields: [{ key: "url", label: "FAQ page URL", placeholder: "https://example.com/faq", required: false, kind: "url" }],
  },
  policy: {
    noun: ["policy", "policies"],
    description: "Refund, privacy and compliance rules the agent must follow.",
    fields: [
      { key: "documents", label: "Policy documents", placeholder: "Refund policy.pdf, Privacy notice.pdf", required: false, kind: "list" },
      { key: "owner", label: "Owner", placeholder: "Legal & Compliance", required: false, kind: "text" },
    ],
  },
  database: {
    noun: ["table", "tables"],
    description: "Read-only tables for caller lookup. Connection credentials are managed by an admin.",
    fields: [
      { key: "displayName", label: "Display name", placeholder: "Customers (read replica)", required: true, kind: "text" },
      { key: "tables", label: "Tables", placeholder: "customers, orders, invoices", required: true, kind: "list", hint: "Comma-separated table names." },
    ],
  },
  api: {
    noun: ["endpoint", "endpoints"],
    description: "A REST API the agent can query. Authentication is configured by an admin.",
    fields: [
      { key: "baseUrl", label: "Base URL", placeholder: "https://api.example.com/v1", required: true, kind: "url" },
      { key: "endpoints", label: "Endpoints", placeholder: "GET /orders/{id}, GET /customers?phone=", required: false, kind: "list" },
    ],
  },
  workflow: {
    noun: ["rule", "rules"],
    description: "Business rules from a voice workflow (booking rules, routing).",
    fields: [{ key: "workflowId", label: "Workflow id", placeholder: "vwf_appointment_booking", required: false, kind: "text" }],
  },
  rag: {
    noun: ["chunk", "chunks"],
    description: "A vector collection for retrieval-augmented generation.",
    fields: [
      { key: "collection", label: "Collection", placeholder: "support-tickets-v3", required: true, kind: "text" },
      { key: "embeddingModel", label: "Embedding model", placeholder: "text-embedding-3-large", required: false, kind: "text" },
    ],
  },
};

/** Keys that look like credentials are rejected: secrets never belong in a knowledge source. */
export const SECRET_CONFIG_KEY = /(password|secret|token|api[_-]?key|credential|private)/i;

export const knowledgeItemLabel = (type: KnowledgeSourceType, n: number) => {
  const [one, many] = KNOWLEDGE_TYPE_SPECS[type].noun;
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
};

/** `GET /voice/knowledge/:id/search?q=` */
export interface KnowledgeSearchResponse {
  query: string;
  results: { title: string; snippet: string; score: number; source: string }[];
  latencyMs: number;
}
