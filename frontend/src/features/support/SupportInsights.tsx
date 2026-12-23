import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { request } from "@/services/api/client";

type Report={
  stats:{topic:string;question:string;source:string;requests:number;positive:number;negative:number;unresolved:number;latency:number}[];
  reviews:{question:string;comment:string;helpful:boolean}[];
  articles:{id:string;question:string;answer:string;approved:boolean}[];
};
export default function SupportInsights(){
  const [open,setOpen]=React.useState(false);
  const report=useQuery({queryKey:["platform","support-insights"],queryFn:()=>request<Report>("/support/insights"),
    enabled:open,gcTime:0});
  const mutation=useMutation({
    mutationFn:({id,...body}:{id?:string;approved?:boolean;question?:string;answer?:string})=>
      request("/support/articles"+(id?"/"+id:""),{method:id?"PATCH":"POST",body}),
    onSuccess:()=>report.refetch()
  });
  return <details className="rounded-xl border bg-white p-4 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Assistant feedback and public knowledge</summary>
    {report.isError&&<p>Could not load the support report.</p>}
    {open&&report.data&&<div className="mt-3 space-y-3 break-words">
      <h3>Last 30 days · frequent questions and gaps</h3>
      <div className="max-h-64 overflow-auto"><table className="w-full text-left">
        <thead><tr>{["Question","Source","Requests","Helpful","Not helpful","Unresolved","Mean ms"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
        <tbody>{report.data.stats.map((r,i)=><tr key={i}>{[r.question,r.source,r.requests,r.positive,r.negative,r.unresolved,r.latency].map((v,j)=><td className="p-2" key={j}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      <details><summary>Latest comments</summary>{report.data.reviews.map((r,i)=><p key={i}>{r.helpful?"Helpful":"Not helpful"} · {r.question} — {r.comment}</p>)}</details>
      <form className="grid gap-2" onSubmit={e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const data=new FormData(form);
        mutation.mutate({question:String(data.get("question")),answer:String(data.get("answer"))},{onSuccess:()=>form.reset()});
      }}>
        <h3>Draft a public FAQ using verified information only. Exclude personal data, pricing and credentials.</h3>
        <input className="rounded border p-2" name="question" placeholder="Public question" required minLength={5} maxLength={200}/>
        <textarea className="rounded border p-2" name="answer" placeholder="Verified answer" required minLength={5} maxLength={800}/>
        <button className="justify-self-start font-semibold text-primary" disabled={mutation.isPending}>Save for review</button>
      </form>
      {mutation.isError&&<p role="alert">Could not save. Check the content and try again.</p>}
      {report.data.articles.map(a=><div key={a.id} className="border-t pt-2">
        <strong>{a.question}</strong><p>{a.answer}</p>
        <button className="text-primary" disabled={mutation.isPending} onClick={()=>mutation.mutate({id:a.id,approved:!a.approved})}>
          {a.approved?"Withdraw from public answers":"Approve for public answers"}
        </button>
      </div>)}
    </div>}
  </details>;
}