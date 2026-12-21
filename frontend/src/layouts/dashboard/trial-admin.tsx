import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, toast } from "@wavenexa/ui";
import { request } from "@/services/api/client";

type Row = {
  id: string; name: string; status: string; converted: boolean; end: string;
  used: number; limit: number; requestedPlan: string | null;
};
type List = { policy: { hours: number; operations: number }; rows: Row[]; more: boolean };
const endpoint = "/platform/trials";
const input = "w-24 rounded-lg border bg-white px-2 py-1.5";

export function TrialAdmin() {
  const [offset, setOffset] = useState(0);
  const [log, setLog] = useState(false);
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["platform-trials", offset], queryFn: () => request<List>(endpoint + "?offset=" + offset) });
  const audit = useQuery({
    queryKey: ["platform-trials", "logs", offset], enabled: log,
    queryFn: () => request<{ createdAt: string; organizationId: string; actorUserId: string; newValue: unknown }[]>(endpoint + "/logs?offset=" + offset),
  });
  const save = useMutation({
    mutationFn: ({ id, ...body }: { id: string; [key: string]: unknown }) => request(endpoint + "/" + id, { method: "POST", body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["platform-trials"] }),
    onError: () => toast.error("Could not apply this change. Refresh and check the subscription status."),
  });
  return (
    <details className="mb-6 rounded-2xl border bg-white p-5 text-sm shadow-sm">
      <summary className="cursor-pointer text-base font-bold text-primary">Trial management</summary>
      {list.isError && <p>Trial management is unavailable.</p>}
      {list.data && (
        <form className="my-4 flex flex-wrap items-center gap-3" onSubmit={e => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          save.mutate({ id: "policy", hours: Number(values.get("hours")), operations: Number(values.get("operations")) });
        }}>
          <label>New trial hours <input className={input} type="number" required name="hours" min={1} max={720} defaultValue={list.data.policy.hours} /></label>
          <label>Operations <input className={input} type="number" required name="operations" min={0} max={10000} defaultValue={list.data.policy.operations} /></label>
          <Button type="submit" disabled={save.isPending}>Save defaults</Button>
          <Button type="button" variant="outline" onClick={() => { setOffset(0); setLog(!log); }}>{log ? "Organizations" : "Audit log"}</Button>
        </form>
      )}
      {log ? audit.data?.map((entry, i) => (
        <p className="break-all border-t py-3" key={i}>{new Date(entry.createdAt).toLocaleString()} ? {entry.organizationId ?? "Policy"} ? {entry.actorUserId ?? "System"} ? {JSON.stringify(entry.newValue)}</p>
      )) : list.data?.rows.map(row => (
        <form key={row.id + row.status + row.limit} className="flex flex-wrap items-center gap-2 border-t py-4" onSubmit={e => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const action = values.get("action");
          const plan = values.get("plan");
          if (!window.confirm(action === "activate"
            ? "Confirm offline authorization for one month of " + plan + " for " + row.name + "?"
            : "Apply " + action + " to " + row.name + "?")) return;
          save.mutate({ id: row.id, action, plan, hours: Number(values.get("hours")), operations: Number(values.get("operations")), confirmed: action === "activate" });
        }}>
          <div className="w-full"><strong>{row.name}</strong> ? {row.status} {row.converted && "? Converted"} ? {row.used}/{row.limit} used ? Trial end {new Date(row.end).toLocaleString()}
            {row.requestedPlan && " ? Requested " + row.requestedPlan}</div>
          <select aria-label="Action" className="rounded-lg border p-2" name="action">
            <option value="limit">Set limit</option>
            {row.status.startsWith("TRIAL_") && <option value="extend">Extend</option>}
            {row.status !== "ACTIVE" && <option value="activate">Activate plan</option>}
            <option value="suspend">Suspend</option>
          </select>
          <label>Limit <input className={input} name="operations" type="number" min={0} max={10000} defaultValue={row.limit} /></label>
          <label>Extra hours <input className={input} name="hours" type="number" min={1} max={720} defaultValue={24} /></label>
          <select aria-label="Paid plan" className="rounded-lg border p-2" name="plan" defaultValue={row.requestedPlan ?? "starter"}>
            <option value="starter">Starter</option><option value="growth">Growth</option><option value="enterprise">Enterprise</option>
          </select>
          <Button type="submit" disabled={save.isPending}>Apply</Button>
        </form>
      ))}
      <Button variant="outline" disabled={!offset} onClick={() => setOffset(offset - 50)}>Previous</Button>
      <Button variant="outline" disabled={log ? audit.data?.length !== 50 : !list.data?.more} onClick={() => setOffset(offset + 50)}>Next</Button>
    </details>
  );
}
