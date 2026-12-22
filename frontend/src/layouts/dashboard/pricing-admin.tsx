import { useState } from "react";
import { useMutation,useQueryClient } from "@tanstack/react-query";
import { Button, toast } from "@wavenexa/ui";
import { codes, useCurrency, type Settings } from "@/currency";
import { request } from "@/services/api/client";

export function PricingAdmin() {
  const {config,configError,fx} = useCurrency();
  const client = useQueryClient();
  const [code,setCode] = useState("INR");
  const [draft,setDraft] = useState<{settings:Settings;version:number}>();
  const save = useMutation({
    mutationFn: (body:{settings:Settings;version:number}) =>
      request("/admin/display-pricing",{method:"POST",body:{...body.settings,version:body.version}}),
    onSuccess: async ()=>{
      await client.invalidateQueries({queryKey:["display-pricing"]});
      setDraft(undefined);
      toast.success("Display prices saved");
    },
    onError:()=>toast.error("Check prices and refresh if another administrator made changes.")
  });
  if (configError) return <p>Currency settings are unavailable. Refresh to retry.</p>;
  if (!config) return <p>Loading currency settings…</p>;
  const {settings,version} = draft ?? config;
  const change = (patch:Partial<Settings>)=>setDraft({version,settings:{...settings,...patch}});
  const input = "min-w-0 w-full rounded-lg border bg-white px-2 py-2";
  return <details className="mb-4 rounded-2xl border bg-white p-5 text-sm shadow-sm">
    <summary className="cursor-pointer text-base font-bold text-primary">Currencies and regional prices</summary>
    <form onSubmit={e=>{e.preventDefault();if(draft) save.mutate(draft)}}>
      <fieldset disabled={save.isPending} className="mt-4 min-w-0 space-y-4">
        <legend>Enabled display currencies</legend>
        <div className="flex flex-wrap gap-3 py-2">{codes.map(c=><label key={c} className="inline-flex min-h-9 items-center gap-1.5 pr-1">
          <input type="checkbox" checked={settings.enabled.includes(c)} disabled={settings.base===c}
            onChange={e=>change({enabled:e.target.checked?[...settings.enabled,c]:settings.enabled.filter(x=>x!==c)})}/> {c}
        </label>)}</div>
        <div className="grid max-w-lg grid-cols-1 min-[375px]:grid-cols-2 gap-3">
          <label>Default<select className={input} value={settings.base} onChange={e=>change({base:e.target.value})}>
            {settings.enabled.map(c=><option key={c}>{c}</option>)}</select></label>
          <label>Edit prices in<select className={input} value={code} onChange={e=>setCode(e.target.value)}>
            {codes.map(c=><option key={c}>{c}</option>)}</select></label>
        </div>
        <p>{fx ? "1 USD = "+fx.rates[code]+" "+code+" · "+new Date(fx.updated).toLocaleString() : "Rates unavailable"}</p>
        <p>Enter monthly and full yearly display prices. Leave blank for catalog prices or estimates. Billing is unchanged.</p>
        {Object.keys(config.catalog).filter(p=>p!=="free").map(plan=>
          <div key={plan} className="grid max-w-2xl grid-cols-1 min-[375px]:grid-cols-2 items-end gap-2 sm:grid-cols-3">
            <strong className="min-[375px]:col-span-2 capitalize sm:col-span-1">{plan.replace("-"," ")}</strong>
            {["monthly","yearly"].map(cycle=>{
              const key = [code,plan,cycle].join(".");
              const step = code==="JPY"?1:0.01;
              return <label key={key}>{cycle} · {code}
                <input className={input} aria-label={plan+" "+cycle+" "+code} type="number" min={step} max={1e9} step={step}
                  value={settings.prices[key]??""} placeholder="Automatic" onChange={e=>{
                    const prices = {...settings.prices};
                    if(e.target.value) prices[key]=Number(e.target.value);
                    else delete prices[key];
                    change({prices});
                  }}/>
              </label>
            })}
          </div>)}
        <Button type="submit" disabled={!draft}>Save currency settings</Button>
      </fieldset>
    </form>
  </details>
}
