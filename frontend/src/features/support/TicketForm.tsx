import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input } from "@wavenexa/ui";
import { ApiError, request } from "@/services/api/client";
import { options, type Scope, type Ticket } from "./api";

export default function TicketForm({access,back,created}:{
  access:Scope; back:()=>void; created:(ticket:Ticket & {emailed:boolean})=>void;
}) {
  const queryClient=useQueryClient();
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState("");
  const [id]=React.useState(()=>crypto.randomUUID());
  const sending=React.useRef(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending.current) return;
    const data=new FormData(event.currentTarget);
    const file=data.get("screenshot");
    if(file instanceof File && file.size>1048576){setError("Choose a PNG up to 1 MB.");return;}
    if(!file || file instanceof File && !file.size) data.delete("screenshot");
    data.set("requestId",id);
    sending.current=true;
    setBusy(true);setError("");
    try{
      const result=await request<Ticket & {emailed:boolean}>("/support/"+access.scope+"/tickets",{
        ...options(access),method:"POST",body:data,
      });
      void queryClient.invalidateQueries({queryKey:["platform","support-tickets"]});
      created(result);
    }catch(e){
      setError(e instanceof ApiError && e.status===400 ? e.message : "Unable to confirm submission. Check your email before retrying. Request ID "+id);
    }finally{sending.current=false;setBusy(false);}
  }
  return <form onSubmit={submit} className="grid flex-1 min-h-0 min-w-0 grid-cols-1 auto-rows-max content-start gap-3 overflow-y-auto overscroll-contain p-4 text-sm [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1">
    <h3 className="text-lg font-bold">Create a support ticket</h3>
    <p className="text-xs text-slate-600">Only these details go to support. Remove private data, passwords, verification codes and payment details, including in screenshots.</p>
    <label>Full name<Input name="name" autoComplete="name" required maxLength={100}/></label>
    <label>Email address<Input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
    <label>Issue category<select name="category" className="h-11 rounded-lg border bg-white px-2">
      {["Account","Billing","Voice","Knowledge","Integrations","Other"].map(c=><option key={c}>{c}</option>)}
    </select></label>
    <label>Subject<Input name="subject" required maxLength={140}/></label>
    <label>Description<textarea name="description" className="rounded-lg border p-2" rows={4} required maxLength={3000}/></label>
    <label>Priority<select name="priority" defaultValue="Normal" className="h-11 rounded-lg border bg-white px-2">
      {["Low","Normal","High","Urgent"].map(c=><option key={c}>{c}</option>)}
    </select></label>
    <label>Screenshot (optional PNG, up to 1 MB)<input type="file" accept="image/png" name="screenshot" className="w-full min-w-0 text-xs file:mr-2 file:rounded-lg file:bg-primary-soft file:p-2"/></label>
    <label className="grid-cols-[auto_1fr] items-center text-xs"><input type="checkbox" name="confirmed" value="yes" required className="size-5"/>I confirm these details and agree to send them to GAVOX AI support.</label>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-between gap-2"><Button type="button" variant="outline" disabled={busy} onClick={back}>Cancel</Button>
      <Button type="submit" loading={busy}>Submit ticket</Button></div>
  </form>;
}
