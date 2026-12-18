import { Button } from "@wavenexa/ui";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { DataTable, QueryState, SelectField, TextField, panel, textValue, useKnowledgeData, useKnowledgeWrite } from "@/features/knowledge-platform/views/components/ui";
import type { Settings } from "@/features/knowledge-platform/models/types";

interface Model { id: string; model: string; dimensions: number }

export function SettingsPage({ modelsOnly = false }: { modelsOnly?: boolean }) {
  const { permissions } = useOrg();
  const canEdit = permissions.has("knowledge:manage");
  const query = useKnowledgeData<Settings>("settings");
  const models = useKnowledgeData<Model[]>("models");
  const write = useKnowledgeWrite();
  const settings = query.data;
  return <div className="space-y-4">
    <QueryState pending={query.isPending || models.isPending} error={query.error ?? models.error} />
    {modelsOnly && models.data && <DataTable headers={["Model ID", "Provider model", "Dimensions", "Default"]}
      rows={models.data.map((model) => [model.id, model.model, model.dimensions, settings?.embeddingModel === model.id ? "Default" : ""])} />}
    {settings && models.data && <form key={JSON.stringify(settings)} className={`${panel} grid gap-4 sm:grid-cols-2`} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      write.mutate({ path: "settings", method: "PUT", data: {
        embeddingModel: textValue(form, "embeddingModel"),
        ...(modelsOnly ? {} : {
          chunkSize: Number(textValue(form, "chunkSize")), chunkOverlap: Number(textValue(form, "chunkOverlap")),
          indexingDelay: Number(textValue(form, "indexingDelay")), retentionDays: Number(textValue(form, "retentionDays")),
          versionRetentionDays: Number(textValue(form, "versionRetentionDays")),
          detectLanguage: form.has("detectLanguage"), enableOcr: form.has("enableOcr"),
        }),
      } });
    }}>
      <fieldset disabled={!canEdit || write.isPending} className="contents">
        <SelectField label="Default embedding model" name="embeddingModel" value={settings.embeddingModel} options={[
          { id: "", name: "Keyword indexing only" },
          ...(settings.embeddingModel && !models.data.some((model) => model.id === settings.embeddingModel)
            ? [{ id: settings.embeddingModel, name: `${settings.embeddingModel} (unavailable)` }] : []),
          ...models.data.map((model) => ({ id: model.id, name: model.model })),
        ]} />
        {!modelsOnly && <>
          <TextField label="Chunk size (characters)" name="chunkSize" type="number" value={settings.chunkSize} required />
          <TextField label="Chunk overlap (characters)" name="chunkOverlap" type="number" value={settings.chunkOverlap} required />
          <TextField label="Indexing delay (minutes)" name="indexingDelay" type="number" value={settings.indexingDelay} required />
          <TextField label="Search and retrieval log retention (days)" name="retentionDays" type="number" value={settings.retentionDays} required />
          <TextField label="Superseded revision retention (days, 0 keeps all)" name="versionRetentionDays" type="number" value={settings.versionRetentionDays} required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="detectLanguage" defaultChecked={settings.detectLanguage} /> Detect language during extraction</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enableOcr" defaultChecked={settings.enableOcr} /> Enable image OCR</label>
        </>}
        {canEdit && <div className="sm:col-span-2"><Button type="submit">{write.isPending ? "Saving…" : "Save settings"}</Button></div>}
      </fieldset>
    </form>}
  </div>;
}
