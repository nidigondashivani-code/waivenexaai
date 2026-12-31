import {preview} from 'vite';
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import {resolve} from 'node:path';
// Use an installed Lighthouse and its matching Puppeteer without adding runtime dependencies.
const tools = createRequire(resolve(process.env.BENCH_TOOLS ?? "../node_modules", "package.json"));
const puppeteer = (await import(pathToFileURL(tools.resolve("puppeteer-core")))).default;
export async function testBrowser(app, session, editId) {
 const server=await preview({configFile:false,root:resolve('../frontend'),build:{outDir:process.env.BENCH_DIST || 'dist'},preview:{host:'127.0.0.1',port:4358,strictPort:true,proxy:{'/api/v1':{target:app.url,changeOrigin:true}}}});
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
 if (process.env.CHECK_RECOVERY) {
   await page.click('a[href="/dashboard/voice/agents"]');
   await waitFor('Benchmark 0');
   await page.click('a[href="/dashboard/voice/agents/new"]');
   await waitFor('Restore edits');
   await page.evaluate(() => Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Restore edits')).click());
   await page.waitForFunction(() => document.querySelector('#agent-name')?.value === 'Pilot');
   console.log('BROWSER unsaved agent restored');
 }
 let posts=0, details=0;
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/agents'))posts++;if(r.method()==='GET'&&/\/agents\/[0-9a-f-]{36}$/.test(r.url()))details++});
 const start = performance.now();
 await page.evaluate(()=>{const b=Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("Create draft")); b.click();b.click()});
 await page.waitForFunction(()=>location.search.includes('step=2'));
 console.log("BROWSER draft click to step 2 ms", Math.round(performance.now()-start));
 await new Promise(r=>setTimeout(r,500));
 console.log('BROWSER double submit POST count',posts,'detail requests',details);
 if(posts!==1||details!==0)throw Error('Draft request regression');
 if (process.env.CHECK_MODELS) {
   const url = new URL(page.url());
   url.pathname = '/dashboard/voice/agents/' + editId;
   url.searchParams.set('step','3');
   await page.goto(url.href);
   const selector = 'section[aria-label="AI model configuration"] select';
   const dev = process.argv.includes('--dev-models');
   const alternative = dev ? 'qwen2.5:3b' : 'qwen2.5:14b';
   await page.waitForFunction((s,n) => document.querySelector(s)?.options.length === n, {}, selector, dev ? 6 : 3);
   if (await page.$eval(selector, el => el.value) !== (dev ? 'llama3.2:3b' : 'llama3.1:8b')) throw Error('Wrong initial model');
   await page.type('#agent-greeting', 'Welcome');
   await page.select(selector, alternative);
   const response = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().includes('/agents/'));
   await page.evaluate(() => Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save draft')).click());
   if (!(await response).ok()) throw Error('Saving model failed');
   await page.reload();
   await page.waitForFunction((s,v) => document.querySelector(s)?.value === v, {}, selector, alternative);
   console.log('BROWSER model persisted after reload');
 }
 if (process.env.CHECK_RECOVERY) {
   const check = await browser.newPage();
   let reads = 0, documents = 0;
   await check.setRequestInterception(true);
   check.on('request', req => {
     if (req.isNavigationRequest() && req.frame() === check.mainFrame()) documents++;
     if (req.method() === 'GET' && new URL(req.url()).pathname.endsWith('/voice/agents') && req.resourceType() === 'fetch') {
       reads++;
       if (reads <= 4 || (reads >= 6 && reads <= 9)) return void req.respond({ status: 503, contentType: 'application/json',
         body: JSON.stringify({message:'Temporary outage',requestId:'recovery-test'}) });
     }
     void req.continue();
   });
   await check.goto(url+'/dashboard/voice/agents');
   await check.waitForFunction(() => document.body.innerText.includes('recovery-test'));
   if (reads !== 4) throw Error('Unexpected automatic retry count '+reads);
   await check.evaluate(() => Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Try Again')).click());
   await check.waitForFunction(() => document.body.innerText.includes('Benchmark 0'));
   if (documents !== 1 || reads !== 5) throw Error('Targeted recovery failed');
   console.log('BROWSER three retries, one manual refetch, no document reload');
   await check.setOfflineMode(true);
   await check.waitForFunction(() => document.body.innerText.includes('offline'));
   // Age past the dashboard's 30-second stale time while offline.
   await new Promise(resolve => setTimeout(resolve, 31000));
   await check.setOfflineMode(false);
   await check.waitForFunction(() => document.body.innerText.includes('Showing the last available data'));
   if (reads !== 9 || !(await check.evaluate(() => document.body.innerText.includes('Benchmark 0')))) {
     throw Error('Cached agents were lost or duplicated during reconnect');
   }
   await check.evaluate(() => Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Try Again')).click());
   await check.waitForFunction(() => !document.body.innerText.includes('Showing the last available data'));
   if (reads !== 10 || documents !== 1) throw Error('Unexpected requests after reconnect');
   console.log('BROWSER offline, automatic reconnect, cache preservation and stale indicator passed');
   await check.close();
 }
 }catch(e){console.log('BROWSER failed',e.message, page.url().split('?')[0],await page.evaluate(()=>document.body.innerText.slice(-130)));throw e}
 } finally {await browser.close();await server.close()}
}
