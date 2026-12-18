import { useParams } from "@/shared/controllers/router";
import { KnowledgePlatform } from "@/features/knowledge-platform/controllers/knowledge-platform";
import type { KnowledgePage } from "@/features/knowledge-platform/models/constants/navigation";

/** `/dashboard/knowledge` and `/dashboard/knowledge/:section` (unknown sections are a 404, see src/routes/index.tsx). */
export default function KnowledgeRoute() {
  const { section = "dashboard" } = useParams<{ section: string }>();
  return <KnowledgePlatform key={section} section={section as KnowledgePage} />;
}
