import type { NavItem } from "@/config/navigation";

export const knowledgePath = "/dashboard/knowledge";

export const knowledgePages = {
  dashboard: ["Dashboard", "LayoutDashboard"],
  bases: ["Knowledge Bases", "Database"],
  collections: ["Collections", "Layers"],
  documents: ["Documents", "FileText"],
  crawler: ["Website Crawler", "Globe"],
  faq: ["FAQs", "MessagesSquare"],
  embeddings: ["Embedding Models", "Brain"],
  chunking: ["Chunking", "ListChecks"],
  search: ["Search", "Search"],
  retrieval: ["Retrieval", "Route"],
  versioning: ["Versioning", "GitBranch"],
  analytics: ["Analytics", "ChartNoAxesCombined"],
  settings: ["Settings", "Settings"],
} as const satisfies Record<string, readonly [string, NavItem["icon"]]>;

export type KnowledgePage = keyof typeof knowledgePages;

export const knowledgeNav = Object.entries(knowledgePages).map(([key, [label, icon]]): NavItem => ({
  label, icon, href: key === "dashboard" ? knowledgePath : `${knowledgePath}/${key}`,
  exact: true, permission: key === "analytics" ? "knowledge:analytics" : "knowledge:read",
}));

export const isKnowledgePath = (path: string) => path === knowledgePath || path.startsWith(`${knowledgePath}/`);
