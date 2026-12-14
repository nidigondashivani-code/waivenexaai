"use client";

import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { isMockData } from "@/config/runtime";
import { AnalyticsPage } from "./analytics/page";
import { ChunkingPage } from "./chunking/page";
import { CollectionsPage } from "./collections/page";
import { CrawlerPage } from "./crawler/page";
import { DashboardPage } from "./dashboard/page";
import { DocumentsPage } from "./documents/page";
import { EmbeddingsPage } from "./embeddings/page";
import { FaqPage } from "./faq/page";
import { Catalog } from "./knowledge-bases/catalog";
import { RetrievalPage } from "./retrieval/page";
import { SearchPage } from "./search/page";
import { SettingsPage } from "./settings/page";
import { VersioningPage } from "./versioning/page";
import { knowledgePages, type KnowledgePage } from "./shared/navigation";

export function KnowledgePlatform({ section }: { section: KnowledgePage }) {
  const { organizationId, permissions } = useOrg();
  const analytics = permissions.has("knowledge:analytics");
  const allowed = permissions.has("knowledge:read") && (section !== "analytics" || analytics);
  const pages = {
    dashboard: <DashboardPage showAnalytics={analytics} />, bases: <Catalog resource="bases" />,
    collections: <CollectionsPage />, documents: <DocumentsPage />, crawler: <CrawlerPage />,
    faq: <FaqPage />, embeddings: <EmbeddingsPage />, chunking: <ChunkingPage />,
    search: <SearchPage />, retrieval: <RetrievalPage />, versioning: <VersioningPage />,
    analytics: <AnalyticsPage />, settings: <SettingsPage />,
  };
  return <main className="mx-auto w-full max-w-[1440px] space-y-5 p-4 sm:p-6 lg:p-8" key={organizationId}>
    <header className="space-y-1">
      <p className="text-sm font-medium text-primary">Knowledge Platform</p>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{knowledgePages[section][0]}</h1>
    </header>
    {allowed && isMockData && <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
      Demo workspace · Browser storage and keyword search
    </p>}
    {allowed ? pages[section] : <p role="alert">Your organization role does not have access to this section.</p>}
  </main>;
}
