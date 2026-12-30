import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Input, toast } from "@wavenexa/ui";
import { request } from "@/services/api/client";

type Model = {
  id: string; name: string; status: string; enabled: boolean; plans: string[]; dailyLimit: number | null;
  errors: number; tokens: number; latency: number | null; count: number; fallbacks: number;
  active: number; capacity: number; memory: number | null; vram: number | null;
};

export function ModelAccess({ organizationId }: { organizationId?: string }) {
  const [open, setOpen] = React.useState(false);
  const client = useQueryClient();
  const models = useQuery({
    queryKey: ["admin", "models", organizationId ?? "global"],
    queryFn: () => request<Model[]>("/admin/models" + (organizationId ? "?organizationId=" + organizationId : "")),
    enabled: open, retry: false, staleTime: 10000,
  });
  const save = useMutation({
    mutationFn: (body: Record<string, string | string[] | boolean | number | null>) => request("/admin/models", { method: "PUT", body }),
    onSuccess: () => {
      toast.success("Model access saved");
      void client.invalidateQueries({ queryKey: ["admin", "models"] });
    },
    onError: () => toast.error("Could not save model access. Check the limits and plan keys."),
  });
  return <details className="rounded-xl border border-border bg-card p-4" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-semibold">{organizationId ? "Organization model access" : "AI models and plan access"}</summary>
    {open && <div className="mt-3 grid gap-3 text-sm">
      <p className="text-xs text-muted-foreground">
        {organizationId ? "Global and subscription restrictions still apply. Leave daily limits blank for no additional cap." :
          "Enter comma-separated plan keys or leave blank for all plans. Active requests are local to this API process."}
        {" "}Usage resets at midnight UTC. Each attempt counts, including fallback attempts.
      </p>
      <Button type="button" size="sm" className="w-fit" variant="outline" loading={models.isFetching} onClick={() => void models.refetch()}>Refresh health</Button>
      {models.isError && <p role="alert">Model status unavailable.</p>}
      {models.data?.map(m => <form key={[organizationId,m.id,m.enabled,m.plans.join(),m.dailyLimit].join(":")}
        className="flex flex-wrap items-center gap-3 border-t border-border pt-3" onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const field = String(form.get("value") ?? "").trim();
          save.mutate({ id: m.id, enabled: form.has("enabled"), ...(organizationId
            ? { organizationId, dailyLimit: field ? Number(field) : null }
            : { plans: field.split(",").map(x => x.trim()).filter(Boolean) }) });
        }}>
        <div className="min-w-0 flex-1 basis-56">
          <strong>{m.name}</strong> &middot; {m.status}
          <p className="text-xs text-muted-foreground">{m.count} attempts / {m.tokens} tokens / {m.errors} errors / {m.fallbacks} fallbacks
            {m.latency != null && " / " + m.latency + " ms avg"}
            {!organizationId && " / " + m.active + " of " + m.capacity + " slots busy"}
            {m.memory != null && " / " + Math.round(m.memory / 1048576) + " MiB loaded / " + Math.round((m.vram ?? 0) / 1048576) + " MiB VRAM"}
          </p>
        </div>
        <label className="flex items-center gap-2"><input name="enabled" type="checkbox" defaultChecked={m.enabled} />Enabled</label>
        <label className="text-xs">{organizationId ? "Daily limit" : "Plan keys"}
          <Input name="value" type={organizationId ? "number" : "text"} min={1} max={1000000}
            defaultValue={organizationId ? m.dailyLimit ?? "" : m.plans.join(", ")} />
        </label>
        <Button size="sm" type="submit" disabled={save.isPending}>Save</Button>
      </form>)}
    </div>}
  </details>;
}
