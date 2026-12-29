import * as React from "react";
import { createPortal } from "react-dom";
import { brandAssets } from "@/components/branding/BrandAssets";
import { useAuth } from "@/controllers/providers/auth-provider";
import type { Scope } from "./api";

const Panel = React.lazy(() => import("./SupportPanel"));

export function SupportLauncher(props: Scope) {
  const {user} = useAuth();
  return <Launcher key={[props.scope, props.organizationId, user?.id].join(":")} {...props} />;
}

function Launcher(props: Scope) {
  const [open,setOpen] = React.useState(false);
  const [mounted,setMounted] = React.useState(false);
  const button = React.useRef<HTMLButtonElement>(null);
  const [client,setClient] = React.useState(false);
  React.useEffect(()=>setClient(true),[]);

  // Avoid covering page actions when closed; reset cleanly below the floating card when open.
  React.useEffect(()=>{
    if(!client) return;
    if(open){
      if(button.current){ button.current.style.bottom = ""; button.current.dataset.lift = "0"; }
      return;
    }
    let frame = 0;
    let scrollTimer: number | undefined;
    function position() {
      frame = 0;
      const el = button.current;
      if(!el) return;
      const rect = el.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = window.innerHeight - parseFloat(getComputedStyle(el).bottom) + Number(el.dataset.lift || 0) - rect.height / 2;
      for(const offset of [0,66,132]){
        const hit = [0,22,-22].some(dx=>[0,22,-22].some(dy=>
          document.elementsFromPoint(x+dx,y-offset+dy).some(node=>
            !el.contains(node) && node.closest("button,a,input,select,textarea,[role=button]"))));
        if (!hit || offset === 132) {
          if (Number(el.dataset.lift ?? 0) !== offset) {
            el.dataset.lift = String(offset);
            el.style.bottom = offset ? "calc(" + (offset + 12) + "px + env(safe-area-inset-bottom))" : "";
          }
          break;
        }
      }
    }
    const schedule=()=>{if(!frame) frame=requestAnimationFrame(position);};
    if(typeof ResizeObserver==="undefined" || !document.elementsFromPoint) return;
    const observer=new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("resize",schedule);
    // Hit-testing the entire stack while scrolling can consume a frame on long lists.
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(schedule, 100);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    schedule();
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener("resize",schedule);window.removeEventListener("scroll",onScroll);window.clearTimeout(scrollTimer);};
  },[client,open]);

  if(!client) return null;
  return createPortal(<>
    <button ref={button} type="button" aria-label={open ? "Minimize GAVOX AI Assistant" : "Open GAVOX AI Assistant"} aria-haspopup="dialog" aria-expanded={open}
      className="fixed right-[calc(12px+env(safe-area-inset-right))] bottom-[calc(12px+env(safe-area-inset-bottom))] z-50 grid size-12 sm:right-[calc(1.25rem+env(safe-area-inset-right))] sm:bottom-[calc(1.25rem+env(safe-area-inset-bottom))] sm:size-14 place-items-center rounded-full border-2 border-white bg-primary shadow-[0_8px_28px_#0b2a6f42] outline-offset-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:transition-transform motion-safe:duration-300 motion-safe:hover:-translate-y-1"
      onClick={()=>{setMounted(true);setOpen(v=>!v);}}>
      <img src={brandAssets.icon} alt="" className="size-9 sm:size-11 rounded-full bg-white p-1" />
    </button>
    {mounted && <React.Suspense fallback={<span role="status" className="fixed right-4 bottom-20 z-30 rounded-xl bg-white p-3 text-sm shadow-lg">Opening assistant…</span>}>
      <Panel {...props} open={open} onHide={()=>setOpen(false)} restoreFocus={()=>button.current?.focus({preventScroll:true})}/>
    </React.Suspense>}
  </>,document.body);
}
