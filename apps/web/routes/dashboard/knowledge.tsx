import { useParams } from "@/lib/router";
import { KnowledgePlatform } from "@/modules/knowledge-platform/knowledge-platform";
import type { KnowledgePage } from "@/modules/knowledge-platform/shared/navigation";

/** `/dashboard/knowledge` and `/dashboard/knowledge/:section` (unknown sections are a 404, see routes/index.tsx). */
export default function KnowledgeRoute() {
  const { section = "dashboard" } = useParams<{ section: string }>();
  return <KnowledgePlatform key={section} section={section as KnowledgePage} />;
}
