import { SearchPage } from "./search-page";

export function RetrievalPage() {
  return <SearchPage retrieval />;
}

export { retrieveKnowledgeContext } from "@/features/knowledge-platform/services/api";
export type { KnowledgeQuery } from "@/features/knowledge-platform/services/api";
