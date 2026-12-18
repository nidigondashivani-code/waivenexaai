import { request } from "@/services/api/client";
import { isMockData } from "@/config/runtime";
import type { SearchResponse } from "@/features/knowledge-platform/models/types";

type Payload = Record<string, unknown> | FormData;
type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export function knowledgeRequest<T>(organizationId: string, path: string, method: Method = "GET", body?: Payload, signal?: AbortSignal) {
  const prefix = isMockData ? `/organizations/${encodeURIComponent(organizationId)}/knowledge` : "/knowledge";
  return request<T>(`${prefix}/${path}`, { method, body, signal, headers: { "x-organization-id": organizationId } });
}

export interface KnowledgeQuery extends Record<string, unknown> {
  query: string;
  consumer?: string;
  mode?: "keyword" | "semantic" | "hybrid";
  topK?: number;
  baseId?: string;
  collectionId?: string;
  language?: string;
  tag?: string;
}

export function searchKnowledge(organizationId: string, input: KnowledgeQuery) {
  return knowledgeRequest<SearchResponse>(organizationId, "search", "POST", input);
}

export function retrieveKnowledgeContext(organizationId: string, input: KnowledgeQuery) {
  return knowledgeRequest<SearchResponse>(organizationId, "retrieve", "POST", input);
}
