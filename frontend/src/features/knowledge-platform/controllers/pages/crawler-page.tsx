import { Button } from "@wavenexa/ui";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { Destination, SelectField, TextField, panel, textValue, useKnowledgeWrite } from "@/features/knowledge-platform/views/components/ui";

export function CrawlerPage() {
  const write = useKnowledgeWrite();
  const { permissions } = useOrg();
  if (!permissions.has("knowledge:manage")) return <p>Knowledge management access is required to import a website.</p>;
  return <form className={`${panel} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    write.mutate({ path: "crawl", method: "POST", data: Object.fromEntries(["url", "mode", "baseId", "collectionId"].map((key) => [key, textValue(input, key)])) });
  }}>
    <TextField label="Website or sitemap URL" name="url" type="url" required />
    <SelectField label="Import mode" name="mode" required options={[
      { id: "single", name: "Single URL" }, { id: "sitemap", name: "Sitemap" }, { id: "domain", name: "Domain crawl" },
    ]} />
    <Destination />
    <div><Button type="submit" disabled={write.isPending}>{write.isPending ? "Importing…" : "Import website"}</Button></div>
    {write.isPending && <progress className="w-full" aria-label="Importing website" />}
  </form>;
}
