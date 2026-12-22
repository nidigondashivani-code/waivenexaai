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
const knowledgeOnly = process.argv.includes("--knowledge");
const focused = knowledgeOnly || process.argv.includes("--focused");
const widths = quick ? [320,360,375,390,400,480,768,1024] : [320,360,375,390,430,480,640,768,1024,1280,1366,1440,1920,2560];
const pages = [...new Set([...readFileSync("tests/dashboards.smoke.test.tsx","utf8").matchAll(/path: "(\/dashboard[^"\[]*)"/g)].map(m=>m[1]))];
if(process.argv.includes("--support")) Object.assign(process.env,{VITE_AUTH_PROVIDER:"api",VITE_DATA_SOURCE:"api",VITE_API_URL:"/api/v1"});
else Object.assign(process.env,{VITE_AUTH_PROVIDER:"mock",VITE_DATA_SOURCE:"mock",VITE_MOCK_PASSWORD:"Vitest-only-1!"});
// The mock router lacks /admin/dashboard. Supply read-only example metrics
// in this Vite test server so the platform layout survives the loading state.
const platformFixture = {
  name: "responsive-platform-fixture",
  enforce: "pre",
  transform(code,id) {
    // Exercise the populated header. The mock API has no credit balance handler.
    if(id.endsWith("/components/credits/CreditBalanceWidget.tsx")){
      return code.replace(/request<WalletSummary>\([^\n]+\)/,
        "Promise.resolve({allocatedCredits:12500000,purchasedCredits:0,usedCredits:5,remainingCredits:12499995})");
    }
    if(!id.endsWith("/features/super-admin/services/api/index.ts")) return;
    const dashboard = {
      stats: {totalOrganizations:42,activeOrganizations:36,totalUsers:1200,activeSubscriptions:30,
        trialUsers:6,monthlyRevenue:740000,aiCreditsConsumed:2500000,aiCallsProcessed:58000,aiRequestsProcessed:89000},
      analytics: {revenue:{daily:23000,monthly:740000,yearly:8880000},subscriptionsByStatus:{ACTIVE:30,TRIAL:6},
        voice:{totalAgents:145,activeAgents:104,totalMinutes:123456},failedPayments:2}
    };
    return code.replace('request<AdminDashboardResponse>("/admin/dashboard")', 'Promise.resolve('+JSON.stringify(dashboard)+')');
  }
};
const server = await createServer({plugins:[platformFixture],server:{host:"127.0.0.1",port:edge?5197:5196,strictPort:true,open:false}});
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
  const heights={320:568,375:812,390:844,768:1024,1024:768,1280:720,1366:768,1440:900,1920:1080,2560:1440};
  const resize=async(width,height=heights[width]??(width<640?720:900),scale=1)=>{
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:scale,mobile:false});
    await wait(180);
  };
  const base=server.resolvedUrls.local[0].slice(0,-1);
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  let checks=0, failures=0;
  async function measure(path,width){
    const report=await run(`(()=>{
      const limit=document.documentElement.clientWidth;
      const excess=Math.max(document.documentElement.scrollWidth-limit, ...[...document.querySelectorAll("#main, [role=dialog]")].map(el=>el.scrollWidth-el.clientWidth));
      const offenders=excess<=1?[]:[...document.querySelectorAll("body *")].filter(el=>{
        const r=el.getBoundingClientRect();
        if(!r.width||r.right<=limit+1||el.closest('svg,[inert],[aria-hidden=true]'))return false;
        for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).overflowX!=="visible")return false;
        return true;
      }).slice(0,3).map(el=>el.tagName+"."+String(el.className).slice(0,68));
      const controls = [...document.querySelectorAll("header button, header a[href]")]
        .map(el => ({name:el.getAttribute("aria-label")||el.textContent.trim(),r:el.getBoundingClientRect()}))
        .filter(({r})=>r.width && r.height);
      const collisions = controls.flatMap(({name,r},i)=>controls.slice(i+1)
        .filter(({r:b})=>Math.min(r.right,b.right)-Math.max(r.left,b.left)>1 &&
          Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)
        .map(b=>[name,b.name,Math.round(Math.min(r.right,b.r.right)-Math.max(r.left,b.r.left))]));
      return {excess,offenders,collisions};
    })()`);
    if (report?.excess > 1) {
      // Recharts and the sidebar use ResizeObserver and may still be settling.
      await wait(450);
      report.excess=await run('Math.max(...[document.documentElement,...document.querySelectorAll("#main, [role=dialog]")].map(el=>el.scrollWidth-el.clientWidth))');
      if (report.excess<=1) report.offenders=[];
    }
    checks++;
    if(!report||report.excess>1||report.offenders.length||report.collisions.length){failures++;console.log("CHECK",path,width,JSON.stringify(report))}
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
    if(path==="/platform/dashboard"){
      await resize(1440);
      for(const [index,size] of [256,72,256].entries()){
        const actual=await run('document.querySelector("aside[data-collapsed]")?.offsetWidth');
        if(actual!==size){console.log("RAIL",size,actual);failures++;break}
        if(index===2) break;
        await run(`document.querySelector('header button[aria-label$="navigation"]:not([aria-label^="Open"])')?.click()`);
        await wait(350);
      }
    }
    if(path==="/" || path==="/dashboard" || path==="/platform/dashboard"){
      await resize(360);
      const button=path==="/"?"Open menu":path==="/platform/dashboard"?"Open Super Admin navigation":"Open navigation";
      await run(`document.querySelector('[aria-label="${button}"]')?.click()`);
      await wait(300);
      if(path==="/")await run(`document.querySelector('[role="dialog"] button[aria-controls]')?.click()`);
      await wait(350);
      const dialog=await run(`document.querySelector('[role="dialog"]')?.getBoundingClientRect().width`);
      console.log("DRAWER",button,dialog);
      if(!dialog||dialog>360) failures++;
      if(path==="/dashboard" && !await run(`["Open apps","Help center"].every(label=>document.querySelector('[role="dialog"] button[aria-label="'+label+'"]')?.offsetWidth)`)){
        console.log("Drawer utilities missing");
        failures++;
      }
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
    if(path==="/dashboard"){
      await resize(320);
      const credit = await run(`document.querySelector('header button[aria-label="AI Credits balance"]')?.offsetWidth`);
      if(!credit) throw Error("Missing populated credit balance");
      await run(`document.querySelector('header button[aria-label="AI Credits balance"]').click()`);
      await wait(300);
      await measure("credit popover",320);
      if(!await run(`document.querySelector('[role="dialog"]')?.innerText.includes("Remaining")`)) failures++;
      await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
      await resize(768);
      await run(`document.querySelector('[aria-label="Expand sidebar"]')?.click()`);
      for(const width of [768,820,912,960]){
        await resize(width);
        await measure("expanded tablet sidebar",width);
      }
      await run(`document.querySelector('[aria-label="Collapse sidebar"]')?.click()`);
    }
    for(const width of widths){await resize(width);await measure(path,width)}
    const action = path === "/dashboard/voice/cloning" ? "Create clone" :
      path === "/dashboard/voice/knowledge" ? "Add source" : null;
    if(action){
      const opened = await run(`(()=>{const button=[...document.querySelectorAll("main button")].find(b=>b.textContent.trim()===${JSON.stringify(action)});button?.click();return !!button})()`);
      if(!opened){console.log("Missing action",action);failures++;return}
      for(let i=0;i<20 && !await run('!!document.querySelector("[role=dialog]")');i++) await wait(150);
      for(const width of widths){
        await resize(width);
        const fits = await run(`(()=>{
          const r=document.querySelector("[role=dialog]")?.getBoundingClientRect();
          return r && r.width>0 && r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1;
        })()`);
        if(!fits){console.log("DIALOG",action,width,"missing or outside viewport");failures++;break}
        await measure(action,width);
      }
    }
    if(!quick && ["/","/login","/dashboard"].includes(path)){
      for(const zoom of [.8,.9,1,1.25,1.5,2]){
        await resize(Math.round(1280/zoom),Math.round(800/zoom),zoom);
        await measure(path,zoom+"x equivalent");
      }
      await resize(740,360);
      await measure(path,"landscape");
    }
  }
  if(process.argv.includes("--pricing")){
    const {checkPricing}=await import("./check-pricing.mjs");
    await checkPricing({call,run,resize,base,wait});
  } else if(process.argv.includes("--support")){
    const {checkWidget}=await import("./check-support.mjs");
    await checkWidget({call,run,resize,base,wait});
  } else await checkApp();
  ws.close();

  async function checkApp(){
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
    // Match the owner fixture in dashboards.smoke.test.tsx. Only the temporary
    // mock profile changes. The application has no separate manager account.
    for(const role of knowledgeOnly ? ["owner"] : ["superadmin","owner","employee"]){
      const ok=await run(`(async()=>{
        localStorage.clear();
        const {signIn}=await import("/src/services/mock/auth.ts");
        const {getDb}=await import("/src/services/mock/db.ts");
        const email="${role==="owner"?"superadmin":role}@waivenexa.ai";
        if("${role}"==="owner") getDb().accounts.find(a=>a.email===email).appRole=null;
        document.cookie="wn_authed=1; Path=/";
        return signIn(email,"Vitest-only-1!",true).ok;
      })()`);
      if(!ok) throw Error("Mock sign-in failed: "+role);
      console.log("ROLE",role);
      const homes={superadmin:"/platform/dashboard",owner:"/dashboard/admin",employee:"/dashboard/employee"};
      await visit(homes[role]);
      if(role==="superadmin") continue;
      const knowledge = await run(`import("/src/features/knowledge-platform/models/constants/navigation.ts").then(({knowledgePages,knowledgePath})=>Object.keys(knowledgePages).filter(section=>section!=="dashboard").map(section=>knowledgePath+"/"+section))`);
      if(!knowledge?.length) throw Error("Missing knowledge navigation");
      const routes=knowledgeOnly ? knowledge : focused ? ["/dashboard","/dashboard/developer","/dashboard/voice/analytics","/dashboard/voice/agents/new","/dashboard/voice/knowledge","/dashboard/voice/cloning"] :
        [...pages,...knowledge,"/dashboard/billing?tab=plans","/dashboard/voice/calls?tab=history"];
      for(const p of role==="owner" ? routes : ["/dashboard"])await visit(p);
    }
    console.log({checks,failures});
    if(failures)process.exitCode=1;
  }
}finally{browser.kill();await server.close()}
