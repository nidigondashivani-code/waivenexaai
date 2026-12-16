"use client";

import type * as React from "react";

import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { isMockData } from "@/config/runtime";
import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/lazy";
import { knowledgePages, type KnowledgePage } from "./shared/navigation";

/** Each section is its own chunk: opening one doesn't download the other twelve. */
const lazy = <P extends object>(load: () => Promise<React.ComponentType<P>>) => dynamic(load, { loading: () => <PageSkeleton /> });
const sections = {
  dashboard: lazy(() => import("./dashboard/page").then((m) => m.DashboardPage)),
  bases: lazy(() => import("./knowledge-bases/catalog").then((m) => m.Catalog)),
  collections: lazy(() => import("./collections/page").then((m) => m.CollectionsPage)),
  documents: lazy(() => import("./documents/page").then((m) => m.DocumentsPage)),
  crawler: lazy(() => import("./crawler/page").then((m) => m.CrawlerPage)),
  faq: lazy(() => import("./faq/page").then((m) => m.FaqPage)),
  embeddings: lazy(() => import("./embeddings/page").then((m) => m.EmbeddingsPage)),
  chunking: lazy(() => import("./chunking/page").then((m) => m.ChunkingPage)),
  search: lazy(() => import("./search/page").then((m) => m.SearchPage)),
  retrieval: lazy(() => import("./retrieval/page").then((m) => m.RetrievalPage)),
  versioning: lazy(() => import("./versioning/page").then((m) => m.VersioningPage)),
  analytics: lazy(() => import("./analytics/page").then((m) => m.AnalyticsPage)),
  settings: lazy(() => import("./settings/page").then((m) => m.SettingsPage)),
};

export function KnowledgePlatform({ section }: { section: KnowledgePage }) {
  const { organizationId, permissions } = useOrg();
  const analytics = permissions.has("knowledge:analytics");
  const allowed = permissions.has("knowledge:read") && (section !== "analytics" || analytics);
  const Dashboard = sections.dashboard;
  const Catalog = sections.bases;
  const pages: Record<KnowledgePage, () => React.ReactNode> = {
    dashboard: () => <Dashboard showAnalytics={analytics} />, bases: () => <Catalog resource="bases" />,
    collections: () => <sections.collections />, documents: () => <sections.documents />, crawler: () => <sections.crawler />,
    faq: () => <sections.faq />, embeddings: () => <sections.embeddings />, chunking: () => <sections.chunking />,
    search: () => <sections.search />, retrieval: () => <sections.retrieval />, versioning: () => <sections.versioning />,
    analytics: () => <sections.analytics />, settings: () => <sections.settings />,
  };
  // The dashboard shell already provides <main> and the page padding.
  return <div className="space-y-5" key={organizationId}>
    <header className="space-y-1">
      <p className="text-sm font-medium text-primary">Knowledge Platform</p>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{knowledgePages[section][0]}</h1>
    </header>
    {allowed && isMockData && <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
      Demo workspace · Browser storage and keyword search
    </p>}
    {allowed ? pages[section]() : <p role="alert">Your organization role does not have access to this section.</p>}
  </div>;
}
