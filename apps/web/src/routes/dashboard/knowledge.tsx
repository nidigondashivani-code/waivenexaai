import { useParams } from "@/shared/router";
import { KnowledgePlatform } from "@/modules/knowledge-platform/knowledge-platform";
import type { KnowledgePage } from "@/modules/knowledge-platform/constants/navigation";

/** `/dashboard/knowledge` and `/dashboard/knowledge/:section` (unknown sections are a 404, see src/routes/index.tsx). */
export default function KnowledgeRoute() {
  const { section = "dashboard" } = useParams<{ section: string }>();
  return <KnowledgePlatform key={section} section={section as KnowledgePage} />;
}
