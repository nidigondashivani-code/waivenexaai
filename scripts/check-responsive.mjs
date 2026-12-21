// Windows local browser layout smoke test. Uses a temporary browser profile and the existing mock API.
import {createServer} from "vite";
import {spawn} from "node:child_process";
import {mkdtempSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";
import {fileURLToPath} from "node:url";
process.chdir(fileURLToPath(new URL("../frontend/",import.meta.url)));
const edge = process.argv.includes("--edge");
const port = edge ? 9367 : 9366;
const quick = process.argv.includes("--quick");
const focused = process.argv.includes("--focused");
const widths = quick ? [320,768,1024] : [320,360,375,390,430,640,768,1024,1280,1366,1440,1920,2560];
const pages = [...readFileSync("tests/dashboards.smoke.test.tsx","utf8").matchAll(/path: "(\/dashboard[^"\[]*)"/g)].map(m=>m[1]);
Object.assign(process.env,{VITE_AUTH_PROVIDER:"mock",VITE_DATA_SOURCE:"mock",VITE_MOCK_PASSWORD:"Vitest-only-1!"});
const server = await createServer({server:{host:"127.0.0.1",port:edge?5197:5196,strictPort:true,open:false}});
await server.listen();
const exe = edge?"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe":"C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser=spawn(exe,["--headless","--no-first-run","--disable-gpu","--remote-debugging-port="+port,"--user-data-dir="+mkdtempSync(join(tmpdir(),"gavox-layout-")),"about:blank"],{windowsHide:true,stdio:"ignore"});
try {
  let tab;
  for(let i=0;i<45&&!tab;i++){
    await wait(300);
    try{tab=(await (await fetch("http://127.0.0.1:"+port+"/json/list")).json()).find(t=>t.type==="page")}catch{}
  }
  if(!tab) throw Error("Browser unavailable");
  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(resolve=>ws.onopen=resolve);
  let id=0;
  const jobs=new Map();
  ws.onmessage=e=>{const msg=JSON.parse(e.data);jobs.get(msg.id)?.(msg.result);jobs.delete(msg.id)};
  const call=(method,params)=>new Promise(resolve=>{jobs.set(++id,resolve);ws.send(JSON.stringify({method,params,id}))});
  const run=async expression=>(await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true}))?.result?.value;
  const resize=async(width,height=width<640?720:900,scale=1)=>{
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:scale,mobile:false});
    await wait(180);
  };
  const base=server.resolvedUrls.local[0].slice(0,-1);
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  let checks=0, failures=0;
  async function measure(path,width){
    const report=await run(`(()=>{
      const limit=document.documentElement.clientWidth;
      const excess=document.documentElement.scrollWidth-limit;
      const offenders=excess<=1?[]:[...document.querySelectorAll("body *")].filter(el=>{
        const r=el.getBoundingClientRect();
        if(!r.width||r.right<=limit+1||el.closest('svg,[inert],[aria-hidden=true]'))return false;
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).overflowX!=="visible")return false;
        return true;
      }).slice(0,3).map(el=>el.tagName+"."+String(el.className).slice(0,68));
      return {excess,offenders};
    })()`);
    if (report?.excess > 1) {
      // Recharts and the sidebar use ResizeObserver and may still be settling.
      await wait(450);
      report.excess=await run('document.documentElement.scrollWidth-document.documentElement.clientWidth');
      if (report.excess<=1) report.offenders=[];
    }
    checks++;
    if(!report||report.excess>1||report.offenders.length){failures++;console.log("CHECK",path,width,JSON.stringify(report))}
  }
  async function visit(path){
    await call("Page.navigate",{url:base+path});
    await wait(350);
    for(let i=0;i<60;i++){
      if(await run('document.readyState==="complete" && !!document.querySelector("h1,form")'))break;
      await wait(160);
    }
    await wait(700);
    if(path==="/" && await run(`!!document.querySelector("#integrations, #security, a[href$='#integrations'], a[href$='#security']")`)) throw Error("Removed landing section or link is still present");
    console.log("PAGE",path,await run('location.pathname+" "+document.body.innerText.trim().slice(0,42).replaceAll("\\n"," ")'));
    if(path==="/" || path==="/dashboard"){
      await resize(360);
      const button=path==="/"?"Open menu":"Open navigation";
      await run(`document.querySelector('[aria-label="${button}"]')?.click()`);
      await wait(300);
      if(path==="/")await run(`document.querySelector('[role="dialog"] button[aria-controls]')?.click()`);
      await wait(350);
      const dialog=await run(`document.querySelector('[role="dialog"]')?.getBoundingClientRect().width`);
      console.log("DRAWER",button,dialog);
      if(!dialog||dialog>360) failures++;
      if(path==="/" && !await run(`document.querySelector('[role="dialog"] ul[aria-label="Products"]')?.clientHeight>0`)) {
        console.log("Products accordion did not open");
        failures++;
      }
      await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
      await wait(200);
      await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
      await wait(250);
      if(await run('!!document.querySelector(\'[role="dialog"]\')')) failures++;
      if(path==="/dashboard" && !await run('document.activeElement?.getAttribute("aria-label")==="Open navigation"')) {
        console.log("Drawer did not restore focus");
        failures++;
      }
    }
    for(const width of widths){await resize(width);await measure(path,width)}
    if(!quick && ["/","/login","/dashboard"].includes(path)){
      for(const zoom of [.8,.9,1,1.25,1.5,2]){
        await resize(Math.round(1280/zoom),Math.round(800/zoom),zoom);
        await measure(path,zoom+"x equivalent");
      }
      await resize(740,360);
      await measure(path,"landscape");
    }
  }
  await visit("/");
  await resize(1920, 900);
  for (const id of ["platform", "products", "pricing", "faq", "pricing", "products", "platform"]) {
    await run(`document.getElementById("${id}")?.scrollIntoView({behavior:"instant"})`);
    await wait(300);
    const active = await run(`document.querySelector('nav[aria-label="Main"] [aria-current="location"]')?.textContent.trim().toLowerCase()`);
    console.log("SCROLL",id,active);
    if (active !== id) failures++;
  }
  const products=await run('Array.from(document.querySelectorAll("ul[aria-label=Products] a"),a=>a.pathname)');
  if(!focused) for(const p of [...new Set(products??[])].slice(0,quick?1:12))await visit(p);
  if(!focused) for(const p of ["/login","/register","/forgot-password","/reset-password","/verify-email"])await visit(p);
  for(const role of focused?["superadmin"]:["superadmin","admin","manager","employee"]){
    const ok=await run(`(async()=>{localStorage.clear();const {signIn}=await import("/src/services/mock/auth.ts");document.cookie="wn_authed=1; Path=/";return signIn("${role}@waivenexa.ai","Vitest-only-1!",true).ok})()`);
    if(!ok) throw Error("Mock sign-in failed: "+role);
    console.log("ROLE",role);
    const routes=focused?["/dashboard","/dashboard/developer","/dashboard/voice/analytics","/dashboard/voice/agents/new"]: [...pages,"/dashboard/billing?tab=plans","/dashboard/voice/calls?tab=history"];
    for(const p of role==="superadmin" ? routes : ["/dashboard"])await visit(p);
  }
  console.log({checks,failures});
  if(failures)process.exitCode=1;
  ws.close();
}finally{browser.kill();await server.close()}
