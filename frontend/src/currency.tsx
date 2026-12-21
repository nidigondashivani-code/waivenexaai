import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, m } from "framer-motion";
import { Check, ChevronDown, Globe } from "lucide-react";
import { API_URL } from "@/config/runtime";
import { usePathname } from "@/shared/controllers/router";

export const codes = ["INR","USD","EUR","GBP","AED","CAD","AUD","SGD","JPY","SAR"];
export type Settings = {enabled:string[]; base:string; prices:Record<string,number>};
type Cycle = "monthly" | "yearly";
type Catalog = Record<string,Record<string,Record<Cycle,number>>>;
type Config = {settings:Settings; version:number; catalog:Catalog};
type FX = {updated:number; rates:Record<string,number>};
const defaults:Settings = {enabled:codes,base:"INR",prices:{}};
const storage = "gavox.displayCurrency";

async function read<T,>(path:string):Promise<T> {
  const response = await fetch(API_URL+"/public/"+path);
  if (!response.ok) throw Error("Pricing unavailable");
  const json = await response.json();
  return json.data ?? json;
}

export function money(amount:number,currency:string) {
  return new Intl.NumberFormat(currency==="INR"?"en-IN":"en-US",{style:"currency",currency}).format(amount);
}

export function displayPrice(code:string, settings:Settings, catalog:Catalog, fx:FX|null|undefined,
  plan:string, cycle:Cycle, amount:number, source:string, divisor=1) {
  const key = plan.replace(/^marketing-/, "");
  const fixed = settings.prices[[code,key,cycle].join(".")];
  const local = catalog[key]?.[code]?.[cycle];
  const value = fixed ?? (local != null ? local/100 : source===code || !amount ? amount : undefined);
  if (value != null) return money(value/divisor,code);
  const ratio = fx && fx.rates[code]! / fx.rates[source]!;
  if (!ratio) return "—";
  const formatted = money(amount*ratio/divisor,code);
  return plan.startsWith("marketing-") ? formatted : "≈ "+formatted;
}

function usePricingState() {
  const config = useQuery({queryKey:["display-pricing"],queryFn:()=>read<Config>("pricing"),refetchInterval:300000});
  const rates = useQuery({queryKey:["display-rates"],queryFn:()=>read<{fx:FX|null}>("rates"),refetchInterval:300000});
  const settings = config.data?.settings ?? defaults;
  const [saved,setSaved] = React.useState(() => {
    try {return localStorage.getItem(storage)} catch {return null}
  });
  const code = saved && settings.enabled.includes(saved) ? saved : settings.base;
  function select(next:string) {
    if (!settings.enabled.includes(next)) return;
    setSaved(next);
    try {localStorage.setItem(storage,next)} catch { /* Session only */ }
  }
  const fx = rates.data?.fx;
  const price = (plan:string,cycle:Cycle,amount:number,source:string,divisor=1) =>
    displayPrice(code,settings,config.data?.catalog ?? {},fx,plan,cycle,amount,source,divisor);
  return {code,select,settings,config:config.data,configError:config.isError,fx,price,loading:rates.isPending};
}

const Context = React.createContext<ReturnType<typeof usePricingState>|null>(null);
export function CurrencyProvider({children}:{children:React.ReactNode}) {
  return <Context.Provider value={usePricingState()}>{children}</Context.Provider>
}
export function useCurrency() {
  const state = React.useContext(Context);
  if (!state) throw Error("CurrencyProvider missing");
  return state;
}

export function PriceNote() {
  const {code,fx,loading} = useCurrency();
  return <span className="block text-xs leading-5 text-muted-foreground">
    Display prices in {code}. Confirm actual charges at checkout.{" "}
    {fx ? <>Converted prices are estimates based on <a className="underline" href="https://www.exchangerate-api.com">ExchangeRate-API</a> rates from {new Date(fx.updated).toLocaleString()}.</>
      : loading ? "Loading exchange rates…" : "— indicates an unavailable estimate."}
  </span>
}

export function CurrencySelector() {
  const {code,settings:{enabled},select} = useCurrency();
  const [open,setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const path = usePathname();
  const id = React.useId();
  const label = (c:string) => c+" "+(c==="AED"?"د.إ":c==="SAR"?"ر.س":new Intl.NumberFormat("en-US",{style:"currency",currency:c,currencyDisplay:"narrowSymbol"})
    .formatToParts(1).find(p=>p.type==="currency")?.value);
  function focus(index:number) {
    root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[(index+enabled.length)%enabled.length]?.focus();
  }
  React.useEffect(()=>setOpen(false),[path]);
  React.useEffect(()=>{
    if (!open) return;
    root.current?.querySelector('[role="menu"]')?.scrollIntoView?.({block:"nearest"});
    focus(enabled.indexOf(code));
    const outside = (e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)) setOpen(false)};
    document.addEventListener("pointerdown",outside);
    return ()=>document.removeEventListener("pointerdown",outside);
  },[open,code,enabled]);
  return <div ref={root} className="relative w-full max-w-56 text-sm text-slate-900 sm:w-44"
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setOpen(false)}}
    onKeyDown={e=>{
      if(e.key==="Escape"){setOpen(false);trigger.current?.focus()}
      if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){
        e.preventDefault();
        if(!open) return setOpen(true);
        const i=Number((e.target as HTMLElement).dataset.index);
        focus(e.key==="Home"?0:e.key==="End"?-1:i+(e.key==="ArrowDown"?1:-1));
      }
    }}>
    <button ref={trigger} type="button" aria-label={"Display currency "+code} aria-haspopup="menu" aria-expanded={open}
      aria-controls={open?id:undefined} onClick={()=>setOpen(!open)}
      className="flex w-full items-center gap-3 rounded-xl border bg-white px-4 py-3 font-semibold shadow-sm transition-colors hover:border-primary">
      <Globe size={17}/>{label(code)}<ChevronDown size={16} className={"ml-auto transition-transform duration-200 "+(open?"rotate-180":"")}/>
    </button>
    <AnimatePresence>{open && <m.div role="menu" aria-label="Display currency" id={id}
      initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:8}} transition={{duration:0.2}}
      className="absolute bottom-full left-0 z-50 mb-2 max-h-[min(55dvh,22rem)] w-64 max-w-[calc(100vw-3rem)] overscroll-contain overflow-auto rounded-xl border bg-white p-1.5 shadow-xl">
      {enabled.map((c,i)=><button key={c} type="button" data-index={i} tabIndex={-1} role="menuitemradio" aria-checked={code===c}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 min-h-11 text-left transition-colors hover:bg-slate-50 focus:bg-blue-50 aria-checked:font-bold aria-checked:text-primary"
        onClick={()=>{select(c);setOpen(false);trigger.current?.focus()}}>
        {label(c)} <span className="text-xs">{new Intl.DisplayNames("en",{type:"currency"}).of(c)}</span>{code===c && <Check size={16} className="ml-auto"/>}
      </button>)}
    </m.div>}</AnimatePresence>
  </div>
}
