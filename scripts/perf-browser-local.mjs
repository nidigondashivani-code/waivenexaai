import {preview} from 'vite';
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import {resolve} from 'node:path';
// Use an installed Lighthouse and its matching Puppeteer without adding runtime dependencies.
const tools = createRequire(resolve(process.env.BENCH_TOOLS ?? "../node_modules", "package.json"));
const puppeteer = (await import(pathToFileURL(tools.resolve("puppeteer-core")))).default;
export async function testBrowser(app, session) {
 const server=await preview({configFile:false,root:resolve('../frontend'),preview:{host:'127.0.0.1',port:4358,strictPort:true,proxy:{'/api/v1':{target:app.url,changeOrigin:true}}}});
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--disable-gpu']});
 try {
 const page=await browser.newPage(), url='http://127.0.0.1:4358';
 await page.setViewport({width:1366,height:768});
 page.setDefaultTimeout(6000);
 await browser.setCookie({name:'wn_refresh',value:session.refreshToken,url,httpOnly:true},{name:'wn_authed',value:'1',url});
 page.on('response',r=>{if(r.status()>=400)console.log('BROWSER HTTP',r.status(),new URL(r.url()).pathname.split('/').pop())});
 page.on('pageerror',e=>console.log('BROWSER error',e.message.slice(0,120)));
 const waitFor=async text=>page.waitForFunction(t=>document.body.innerText.includes(t),{},text);
 try{
 await page.goto(url+'/dashboard/voice/agents',{waitUntil:'domcontentloaded'});
 await waitFor('Benchmark 0');
 console.log('BROWSER cold',await page.evaluate(()=>Math.round(performance.now())));
 await new Promise(r=>setTimeout(r,350));
 console.log('BROWSER requests',await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/')).map(r=>new URL(r.name).pathname.split('/').pop()).join(',')));
 for(let i=0;i<4;i++){
 for(const [href,text] of [['/dashboard/voice/agents/new','Create draft'],['/dashboard/voice/agents','Benchmark 0']]){
 const t=await page.evaluate(h=>{const el=document.querySelector('a[href="'+h+'"]');if(!el)throw Error('Link not found '+h);el.click();return performance.now()},href);
 await waitFor(text);
 console.log('BROWSER navigation',i,text,await page.evaluate(start=>Math.round(performance.now()-start),t));
 }}
 const {default:lighthouse}=await import(pathToFileURL(tools.resolve("lighthouse")));
 const {lhr}=await lighthouse(url+'/dashboard/voice/agents',{port:Number(new URL(browser.wsEndpoint()).port),onlyCategories:['performance'],disableStorageReset:true,logLevel:'error'});
 console.log('BROWSER lighthouse',lhr.finalDisplayedUrl,lhr.categories.performance.score,lhr.audits['largest-contentful-paint'].displayValue,lhr.audits['total-blocking-time'].displayValue);
 await page.goto(url+'/dashboard/voice/agents/new');
 await waitFor('Create draft');
 await page.waitForSelector('#agent-name');
 await page.type('#agent-name','Pilot');
 let posts=0, details=0;
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/agents'))posts++;if(r.method()==='GET'&&/\/agents\/[0-9a-f-]{36}$/.test(r.url()))details++});
 const start = performance.now();
 await page.evaluate(()=>{const b=Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("Create draft")); b.click();b.click()});
 await page.waitForFunction(()=>location.search.includes('step=2'));
 console.log("BROWSER draft click to step 2 ms", Math.round(performance.now()-start));
 await new Promise(r=>setTimeout(r,500));
 console.log('BROWSER double submit POST count',posts,'detail requests',details);
 if(posts!==1||details!==0)throw Error('Draft request regression');
 }catch(e){console.log('BROWSER failed',e.message, page.url().split('?')[0],await page.evaluate(()=>document.body.innerText.slice(-130)));throw e}
 } finally {await browser.close();await server.close()}
}
