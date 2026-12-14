import { notFound } from "next/navigation";
import { KnowledgePlatform } from "@/modules/knowledge-platform/knowledge-platform";
import { knowledgePages, type KnowledgePage } from "@/modules/knowledge-platform/shared/navigation";

type Props = { params: Promise<{ section: string }> };

async function sectionFrom({ params }: Props): Promise<KnowledgePage> {
  const { section } = await params;
  if (!Object.hasOwn(knowledgePages, section) || section === "dashboard") notFound();
  return section as KnowledgePage;
}

export async function generateMetadata(props: Props) {
  const section = await sectionFrom(props);
  return { title: knowledgePages[section][0] };
}

export default async function Page(props: Props) {
  return <KnowledgePlatform section={await sectionFrom(props)} />;
}
