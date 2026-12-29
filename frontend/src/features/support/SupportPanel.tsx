import {useCurrency} from "@/currency";
import {options} from "./api";
import {ThumbsUp,ThumbsDown} from "lucide-react";
import * as React from "react";
import * as Dialog from "radix-ui/dialog";
import { ArrowUp, Check, CheckCircle2, Copy, Headphones, MailCheck, Maximize2, Minimize2, Minus, Square, Trash2, X } from "lucide-react";
import { brandAssets } from "@/components/branding/BrandAssets";
import { ApiError, request } from "@/services/api/client";
import { cn } from "@wavenexa/ui";
import { chat, type Scope, type Event } from "./api";
import TicketForm from "./TicketForm";
import "./support.css";

const welcome = "Hello! 👋 I'm GAVOX AI Assistant. How can I help you today?";
const suggestions = ["What is GAVOX AI?", "Explore AI Voice Agents", "View Pricing Plans", "Start Free Trial",
  "How do AI calls work?", "Troubleshoot an Issue", "Help with Login", "Contact Support", "Request a Demo"];
interface TicketInfo { id: string; status: string; emailed: boolean }
interface Message extends Event { text: string; user?: boolean; time: number; ticket?: TicketInfo }
const initial=():Message[]=>[{text:welcome,time:Date.now()}];

function formatTicketStatus(status: string) {
  const s = status.trim().toLowerCase();
  if (!s) return "Open";
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

const TicketConfirmationCard = React.memo(function TicketConfirmationCard({ info, time }: { info: TicketInfo; time: number }) {
  const [copied, setCopied] = React.useState(false);

  async function copyId() {
    try {
      await navigator.clipboard.writeText(info.id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts; ignore silently.
    }
  }

  return (
    <div className="flex items-start gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
      <img className="size-7 shrink-0 rounded-full border bg-white p-1" src={brandAssets.icon} alt="GAVOX AI" />
      <div
        role="status"
        className="w-full max-w-[90%] min-w-0 rounded-2xl rounded-tl-sm border border-emerald-200/80 bg-white p-3.5 text-slate-800 shadow-xs"
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70">
            <CheckCircle2 aria-hidden className="size-4.5" />
          </span>
          <h3 className="min-w-0 text-sm font-bold leading-snug text-foreground">Ticket created successfully!</h3>
        </div>

        <dl className="mt-3 space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="shrink-0 font-medium text-slate-500">Ticket ID</dt>
            <dd className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-mono text-[11px] font-semibold text-foreground" title={info.id}>
                {info.id}
              </span>
              <button
                type="button"
                onClick={() => void copyId()}
                aria-label={copied ? "Ticket ID copied" : "Copy ticket ID"}
                title={copied ? "Copied!" : "Copy ticket ID"}
                className="grid size-7 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary/30 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {copied ? <Check aria-hidden className="size-3.5 text-emerald-600" /> : <Copy aria-hidden className="size-3.5" />}
              </button>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
            <dt className="shrink-0 font-medium text-slate-500">Status</dt>
            <dd>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
                {formatTicketStatus(info.status)}
              </span>
            </dd>
          </div>
        </dl>

        {info.emailed ? (
          <p className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <MailCheck aria-hidden className="size-3.5 shrink-0" />
            <span>Confirmation email sent successfully.</span>
          </p>
        ) : (
          <p className="mt-2.5 text-xs text-slate-600">Please save your ticket ID for future reference.</p>
        )}

        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
          Our support team will review your request and get back to you shortly.
        </p>

        <div className="mt-2 text-[10px] text-slate-500">
          <time dateTime={new Date(time).toISOString()}>{new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
        </div>
      </div>
    </div>
  );
});

// Render a restricted Markdown subset as React text nodes. Links come only from the server route map.
function Answer({text}:{text:string}){
  return <>{text.replace(/^[-*] /gm,"• ").split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part,i)=>
    i%2===0?part:part.startsWith("**")?<strong key={i}>{part.slice(2,-2)}</strong>:<code key={i}>{part.slice(1,-1)}</code>)}</>;
}

function Rating({token,scope}:{token:string;scope:Scope}){
  const [choice,setChoice]=React.useState<boolean>();
  const [status,setStatus]=React.useState("");
  if(status==="Sent")return <span role="status"> · Thanks!</span>;
  if(choice===undefined)return <span className="ml-2 inline-flex gap-2 align-middle">
    <button type="button" aria-label="Helpful" onClick={()=>setChoice(true)}><ThumbsUp size={14}/></button>
    <button type="button" aria-label="Not helpful" onClick={()=>setChoice(false)}><ThumbsDown size={14}/></button>
  </span>;
  return <form className="mt-1 text-xs" onSubmit={async e=>{
    e.preventDefault();
    const note=String(new FormData(e.currentTarget).get("note")??"");
    setStatus("Sending");
    try{
      await request("/support/"+scope.scope+"/feedback",{...options(scope),method:"POST",body:{token,helpful:choice,note}});
      setStatus("Sent");
    }catch{setStatus("Could not send. Remove private details or try again.");}
  }}>
    <label>Optional feedback for support. Omit personal details.
      <textarea name="note" maxLength={500} rows={2} className="block w-full rounded border p-1"/>
    </label>
    <button disabled={status==="Sending"} className="mr-3 font-semibold text-primary">Send feedback</button>
    <button type="button" onClick={()=>{setChoice(undefined);setStatus("");}}>Cancel</button>
    <span role="status">{status}</span>
  </form>;
}

const Bubble=React.memo(function Bubble({message:m,hide,scope}:{scope:Scope;message:Message;hide:()=>void}){
  if (m.ticket) return <TicketConfirmationCard info={m.ticket} time={m.time} />;
  return <div className={cn("flex items-start gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200",m.user && "justify-end")}>
    {!m.user && <img className="size-7 shrink-0 rounded-full border bg-white p-1" src={brandAssets.icon} alt="GAVOX AI"/>}
    <div className={cn("max-w-[86%] min-w-0 rounded-2xl px-3.5 py-2.5 text-sm leading-5",m.user?"rounded-tr-sm bg-primary text-white":"rounded-tl-sm border border-blue-100 bg-white text-slate-800 shadow-xs")}>
      <p className="whitespace-pre-wrap">{m.user?m.text:<Answer text={m.text}/>}</p>
      {m.link && /^(\/(?!\/)|mailto:)/.test(m.link) && <a href={m.link} className="mt-2 block font-semibold text-primary underline underline-offset-2" onClick={hide}>{m.title} →</a>}
      <div className={cn("mt-1 text-[10px]",m.user?"text-blue-100":"text-slate-500")}>
        {m.source==="guide"?"Support guide · ":m.source==="catalog"?"Plan catalog · ":m.source==="ai"?"AI · ":""}
        <time dateTime={new Date(m.time).toISOString()}>{new Date(m.time).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time>
        {m.feedback&&<Rating token={m.feedback} scope={scope}/>}
      </div>
    </div>
  </div>;
});

type Props=Scope & {open:boolean;onHide:()=>void;restoreFocus:()=>void};
export default function SupportPanel(props:Props){
  const {code}=useCurrency();
  const {open,onHide,restoreFocus}=props;
  const [messages,setMessages]=React.useState(initial);
  const [draft,setDraft]=React.useState("");
  const [status,setStatus]=React.useState("Checking availability…");
  const [language,setLanguage]=React.useState("auto");
  const [busy,setBusy]=React.useState(false);
  const [expanded,setExpanded]=React.useState(false);
  const [ticket,setTicket]=React.useState(false);
  const [error,setError]=React.useState("");
  const [retry,setRetry]=React.useState<{message:string;context?:string}>();
  const [partial,setPartial]=React.useState("");
  const [followUps,setFollowUps]=React.useState<string[]>([]);
  const context=React.useRef<string|undefined>(undefined);
  const current=React.useRef<AbortController|null>(null);
  const log=React.useRef<HTMLDivElement>(null);
  const input=React.useRef<HTMLTextAreaElement>(null);
  const [bounds,setBounds]=React.useState<React.CSSProperties>({});
  const lastActivity=React.useRef(Date.now());
  const clear=React.useCallback(()=>{
    current.current?.abort();current.current=null;
    setBusy(false);setPartial("");setRetry(undefined);setFollowUps([]);setMessages(initial());setDraft("");setError("");context.current=undefined;
  },[]);
  React.useEffect(()=>()=>{
    current.current?.abort();
    current.current=null;
  },[]);
  React.useEffect(()=>{
    if(!open) return;
    const abort=new AbortController();
    const check=()=>request<{ready:boolean}>("/support/status",{auth:false,signal:abort.signal})
      .then(s=>{if(!abort.signal.aborted)setStatus(s.ready?"AI available":"Gavox Online");})
      .catch(()=>{if(!abort.signal.aborted)setStatus("Service unavailable");});
    void check();
    const interval=setInterval(check,60000);
    const viewport=window.visualViewport;
    function resize(){
      setBounds(viewport?{height:viewport.height,top:viewport.offsetTop}:{});
    }
    resize();
    viewport?.addEventListener("resize",resize);
    viewport?.addEventListener("scroll",resize);
    return ()=>{
      clearInterval(interval);abort.abort();
      viewport?.removeEventListener("resize",resize);
      viewport?.removeEventListener("scroll",resize);
    };
  },[open]);
  React.useEffect(()=>{
    const timer=setInterval(()=>{
      if(Date.now()-lastActivity.current>1800000){clear();lastActivity.current=Date.now();}
    },15000);
    return ()=>clearInterval(timer);
  },[clear]);
  React.useEffect(()=>{
    if(open && !ticket && log.current) log.current.scrollTop=messages.length===1&&!error?0:log.current.scrollHeight;
  },[messages,partial,busy,error,open,ticket,bounds]);

  async function submit(raw:string,again=false){
    const message=raw.trim();
    if(!message || current.current) return;
    if(/(?:password|otp|pin|token|secret|api[_ -]?key)\s*(?:is\s+(?!(?:invalid|incorrect|wrong|not|missing|expired|blocked|reset|forgotten)\b)|=|:)\s*\S+|\b(?:\d[ -]?){6,19}\b|(?:sk|wnk)[_-][\w-]{8,}/i.test(message)){
      setError("Remove passwords, verification codes, card numbers and keys before sending.");return;
    }
    const previous=again?retry?.context:context.current;
    const attempt={message,context:previous};
    setRetry(undefined);
    if(again)context.current=previous;
    const controller=new AbortController();
    current.current=controller;
    lastActivity.current=Date.now();
    setDraft("");setError("");setBusy(true);setPartial("");setFollowUps([]);
    setMessages(old=>again?(old.at(-1)?.user?old:old.slice(0,-1)):[...old.slice(-39),{user:true,text:message,time:Date.now()}]);
    let text="";
    const timeout=setTimeout(()=>controller.abort(),45000);
    try{
      await chat(props,{message,currency:code,language,context:context.current},controller.signal,event=>{
        if(event.reset){text="";setPartial("");}
        if(event.delta){text+=event.delta;setPartial(text);}
        if(event.done){
          context.current=event.context;
          if(event.retryable)setRetry(attempt);
          if(event.source==="ai") setStatus("AI available");
          if(event.retryable) setStatus("Gavox Online");
          setFollowUps(Array.isArray(event.suggestions)?event.suggestions.filter(q=>q.toLowerCase()!==message.toLowerCase()):[]);
          setMessages(old=>[...old,{text,time:Date.now(),feedback:event.feedback,link:event.link,title:event.title,source:event.source,escalation:event.escalation}]);
        }
      });
    }catch(e){
      if(current.current===controller){
        if(!(e instanceof ApiError && [400,403].includes(e.status)))setRetry(attempt);
        setError(controller.signal.aborted?"Reply stopped. Try again when ready.":e instanceof ApiError && [400,403,429].includes(e.status)?e.message:
          "Couldn’t get a reply. Please try again or create a support ticket.");
        if(!controller.signal.aborted && (!(e instanceof ApiError)||e.status>=500||e.status===0))setStatus("Service unavailable");
      }
    }finally{
      clearTimeout(timeout);
      if(current.current===controller){current.current=null;setBusy(false);setPartial("");}
    }
  }

  function close(){onHide();clear();setTicket(false);setExpanded(false);}
  const control="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-white/15 focus-visible:outline-2";
  return <Dialog.Root open={open} modal={false} onOpenChange={value=>{if(!value)onHide();}}>
    <Dialog.Portal>
      <div style={bounds} data-compact={Number(bounds.height)<=500||undefined} data-state={open?"open":"closed"} className="support-position pointer-events-none fixed inset-0 z-50 flex h-dvh items-end justify-end">
        <Dialog.Content data-expanded={expanded || undefined} className={cn("gavox-support pointer-events-auto flex min-h-0 flex-col overflow-hidden rounded-[16px] border border-primary/12 bg-white text-primary shadow-[0_18px_48px_-12px_rgb(11_42_111/0.28)] outline-none [overflow-wrap:anywhere] lg:rounded-3xl")}
          onInteractOutside={e=>{if((e.target as HTMLElement)?.closest?.('[aria-haspopup="dialog"]')) e.preventDefault();}}
          onCloseAutoFocus={e=>{e.preventDefault();restoreFocus();}}
          onOpenAutoFocus={e=>{if(window.matchMedia("(min-width:640px) and (pointer:fine)").matches && !ticket){e.preventDefault();input.current?.focus();}}}>
          <header className="flex shrink-0 items-center gap-1 bg-linear-to-r from-[#0b2a6f] to-[#154ca4] px-2 py-3 text-white sm:px-3">
            <img src={brandAssets.icon} alt="" className="mr-1 size-9 shrink-0 rounded-full bg-white p-1"/>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-sm leading-tight font-bold">GAVOX AI Assistant</Dialog.Title>
              <Dialog.Description role="status" className="mt-1 flex items-center gap-1 text-[11px] leading-tight text-blue-50">
                <span className={cn("size-2 shrink-0 rounded-full",status==="AI available"||status==="Gavox Online"?"bg-emerald-300":status==="Service unavailable"?"bg-amber-300":"bg-sky-200")}/>{status}
              </Dialog.Description>
            </div>
            <button className={control} aria-label="Minimize" onClick={onHide}><Minus size={17}/></button>
            <button className={cn(control,"hidden lg:grid")} aria-label={expanded?"Restore size":"Expand"} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
            <button className={control} aria-label="Close and clear conversation" onClick={close}><X size={19}/></button>
          </header>
          {ticket?<TicketForm access={props} back={()=>setTicket(false)} created={result=>{
            setTicket(false);setRetry(undefined);setFollowUps([]);
            setMessages(old=>[...old,{time:Date.now(),text:"Ticket created successfully!",ticket:{id:result.id,status:result.status,emailed:result.emailed}}]);
          }}/>:<>
            <div ref={log} role="log" aria-label="Conversation" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#f5f8ff] p-3 sm:p-4">
              {messages.map((m,i)=><Bubble key={m.time+"-"+i} message={m} scope={props} hide={onHide}/>)}
              {messages.length===1 && <div className="flex flex-wrap gap-1.5">
                {suggestions.map(q=><button key={q} onClick={()=>void submit(q)} className="min-h-9 rounded-2xl border border-blue-200 bg-white px-3 py-1.5 text-left text-xs font-semibold transition-colors hover:border-blue-400 hover:bg-blue-50">{q}</button>)}
              </div>}
              {!busy && messages.length>1 && followUps.length>0 && !error && <div aria-label="Suggested follow-up questions" className="flex flex-wrap gap-1.5 pl-9">
                {followUps.map(q=><button key={q} type="button" onClick={()=>void submit(q)} className="min-h-8 rounded-full border border-blue-200/90 bg-white px-3 py-1 text-left text-[11px] font-semibold text-primary transition-colors hover:border-blue-400 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-ring">{q}</button>)}
              </div>}
              {busy && (partial?<p aria-live="off" className="rounded-xl bg-white p-3 text-sm whitespace-pre-wrap">{partial}</p>:
                <div role="status" className="flex w-fit gap-1 rounded-full bg-white p-3"><span className="sr-only">Preparing reply</span>{[0,1,2].map(i=><span key={i} style={{animationDelay:i*140+"ms"}} className="size-2 rounded-full bg-blue-500 motion-safe:animate-pulse"/>)}</div>)}
              {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{error}</p>}
              {retry&&!busy&&<button type="button" className="min-h-10 rounded-xl border border-blue-200 bg-white px-4 text-sm font-semibold" onClick={()=>void submit(retry.message,true)}>Retry AI response</button>}
            </div>
            <div className="support-composer shrink-0 border-t px-3 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-x-1 text-xs font-semibold">
                <select aria-label="Response language" title="Choose a response language" className="min-h-10 max-w-full rounded-lg bg-white px-1" value={language} onChange={e=>setLanguage(e.target.value)}>
                  <option value="auto">Auto-detect language</option>
                  <option value="en">English</option>
                  <option value="hinglish">Hinglish (Hindi + English)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                  <option value="mr">Marathi (मराठी)</option>
                  <option value="te">Telugu (తెలుగు)</option>
                </select>
                <button disabled={busy} className="flex min-h-10 items-center gap-1 hover:underline disabled:opacity-50" onClick={()=>setTicket(true)}><Headphones size={15}/>Create ticket</button>
                <button aria-label="Clear conversation" className="grid size-10 place-items-center rounded-lg hover:bg-slate-100" onClick={clear}><Trash2 size={16}/></button>
              </div>
              <form className="flex items-end gap-1 rounded-2xl border bg-slate-50 p-1 focus-within:border-blue-500" onSubmit={e=>{e.preventDefault();void submit(draft);}}>
                <textarea ref={input} aria-label="Message" placeholder="Ask a question…" rows={1} maxLength={1200} value={draft}
                  className="max-h-24 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base text-slate-900 outline-none [field-sizing:content]"
                  onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void submit(draft);}}}
                  onChange={e=>{lastActivity.current=Date.now();setDraft(e.target.value);}}/>
                {busy?<button type="button" aria-label="Stop reply" className="grid size-11 place-items-center rounded-xl bg-primary text-white" onClick={()=>current.current?.abort()}><Square size={15}/></button>:
                <button type="submit" aria-label="Send" disabled={!draft.trim()} className="grid size-11 place-items-center rounded-xl bg-primary text-white hover:bg-blue-700 disabled:opacity-50"><ArrowUp size={20}/></button>}
              </form>
            </div>
          </>}
        </Dialog.Content>
      </div>
    </Dialog.Portal>
  </Dialog.Root>;
}
