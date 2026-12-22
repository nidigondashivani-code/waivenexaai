import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@wavenexa/ui";
import { request } from "@/services/api/client";
import type { Ticket, Details } from "./api";

const path="/support/tickets";
const key=["platform","support-tickets"];
export default function SupportInbox(){
  const client=useQueryClient();
  const [cursor,setCursor]=React.useState<string|null>(null);
  const [id,setId]=React.useState<string>();
  const [status,setStatus]=React.useState("");
  const list=useQuery({
    queryKey:[...key,cursor],gcTime:0,retry:false,
    queryFn:({signal})=>request<{tickets:Ticket[];next:string|null}>(path+(cursor?"?cursor="+cursor:""),{signal}),
  });
  const detail=useQuery({
    queryKey:[...key,"ticket",id],enabled:!!id,gcTime:0,retry:false,
    queryFn:({signal})=>request<Details>(path+"/"+id,{signal}),
  });
  const change=useMutation({
    mutationFn:()=>request<Ticket>(path+"/"+id,{method:"PATCH",body:{status}}),
    onSuccess:async()=>{await client.invalidateQueries({queryKey:key});setId(undefined);},
  });
  const ticket=detail.data;
  return <Card className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">Support tickets</h2>
      <Button variant="outline" onClick={()=>void list.refetch()}>Refresh</Button>
    </div>
    {list.isPending?"Loading tickets…":list.isError?<p role="alert">Could not load the support inbox.</p>:
      list.data.tickets.length===0?"No tickets found.":list.data.tickets.map(t=>
        <button key={t.id} className="grid w-full gap-1 rounded-xl border p-3 text-left text-sm hover:bg-primary-soft" onClick={()=>{setId(t.id);setStatus("");change.reset();}}>
          <strong>{t.subject}</strong><span>{t.priority} · {t.category} · {t.status.replace("_"," ")} · {new Date(t.createdAt).toLocaleString()}</span>
          <span className="text-xs text-muted-foreground">{t.id}</span>
        </button>)}
    <div className="flex flex-wrap gap-2">
      {cursor&&<Button variant="outline" onClick={()=>setCursor(null)}>Newest</Button>}
      {list.data?.next&&<Button variant="outline" onClick={()=>setCursor(list.data.next)}>Older tickets</Button>}
    </div>
    <Dialog open={!!id} onOpenChange={open=>{if(!open&&!change.isPending)setId(undefined);}}>
      <DialogContent>
        <DialogHeader><DialogTitle>{ticket?.subject??"Support request"}</DialogTitle><DialogDescription>{id}</DialogDescription></DialogHeader>
        {detail.isError?<p role="alert">Ticket unavailable.</p>:!ticket?"Loading details…":<>
          <p>{ticket.name} · <a className="underline" href={"mailto:"+encodeURIComponent(ticket.email)}>{ticket.email}</a></p>
          <p className="text-xs">{ticket.category} · {ticket.priority} · {ticket.organizationId??"No organization attached"}</p>
          <p className="whitespace-pre-wrap">{ticket.description}</p>
          {ticket.screenshot&&<img src={"data:image/png;base64,"+ticket.screenshot} alt="Submitted screenshot" className="max-w-full rounded-lg"/>}
          <label className="grid gap-2">Status<select className="min-h-11 rounded-lg border bg-white px-3" value={status||ticket.status} onChange={e=>setStatus(e.target.value)}>
            <option value="OPEN">Open</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option>
          </select></label>
          {change.isError&&<p role="alert">Status update failed.</p>}
          <Button loading={change.isPending} disabled={!status||status===ticket.status} onClick={()=>change.mutate()}>Confirm status change</Button>
        </>}
      </DialogContent>
    </Dialog>
  </Card>;
}
