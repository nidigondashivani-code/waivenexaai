import {DEFAULT_PLANS, toPlanDefinition} from "../backend/src/constants/billing/plans.ts";

// Local browser fixtures only. Keep plan amounts and benefits sourced from the backend.
export async function checkPricing({call,run,resize,base,wait}) {
  const plans=DEFAULT_PLANS.map(p=>({...p,credits:p.monthlyCredits,isTrial:p.trialDays>0,duration:p.trialDays+" Days"}));
  const catalog=Object.fromEntries(plans.map(p=>[p.key,toPlanDefinition(p).prices]));
  const rates={INR:85,USD:1,EUR:.9,GBP:.75,AED:3.67,CAD:1.39,AUD:1.5,SGD:1.3,JPY:150,SAR:3.75};
  const data={"/plans":{plans},"/public/pricing":{catalog,settings:{enabled:Object.keys(rates),base:"INR",prices:{}}},
    "/public/rates":{fx:{updated:Date.now(),rates}}};
  const motion=process.argv.includes("--motion");
  if(motion) await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
  await call("Page.enable",{});
  await call("Page.addScriptToEvaluateOnNewDocument",{source:`{
    const fixtures=${JSON.stringify(data)}, original=window.fetch;
    window.fetch=(input,options)=>{
      const path=new URL(input.url||input,location.href).pathname;
      const key=Object.keys(fixtures).find(k=>path.endsWith(k));
      return key ? Promise.resolve(Response.json(fixtures[key])) : original(input,options);
    }
  }`});
  await resize(1440);
  await call("Page.navigate",{url:base+"/"});
  for(let i=0;i<120;i++){
    if(await run('document.querySelectorAll("#pricing article").length===5')) break;
    await wait(200);
  }
  if(!await run('document.querySelectorAll("#pricing article").length===5')) throw Error("Plans missing");
  await run('document.fonts.ready.then(()=>document.querySelector(\'nav[aria-label="Main"] a[href$="#pricing"]\').click())');
  await wait(motion ? 2600 : 850);
  const top=await run('document.querySelector("#pricing").getBoundingClientRect().top');
  if(top==null || top<70 || top>130) throw Error("Pricing anchor at "+top);
  const starter=await run(`(()=>{
    const cards=[...document.querySelectorAll("#pricing article")];
    if(!cards.every(c=>getComputedStyle(c).opacity==="1")) return;
    const r=cards[1].getBoundingClientRect();
    return {x:r.x+50,y:r.y+50,top:r.top};
  })()`);
  if(!starter) throw Error("Pricing cards did not finish entering");
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:starter.x,y:starter.y});
  await wait(450);
  const lift=starter.top-await run('document.querySelectorAll("#pricing article")[1].getBoundingClientRect().top');
  if(Math.abs(lift-(motion?4:0))>0.5) throw Error("Unexpected hover lift "+lift);
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",x:1,y:1});
  await wait(400);
  if(process.argv.includes("--preview")){
    const {writeFileSync}=await import("node:fs");
    for(const width of [1440,320]){
      await resize(width,1180);
      await run('document.querySelector("#pricing").scrollIntoView({behavior:"instant"})');
      await wait(750);
      const image=await call("Page.captureScreenshot",{format:"png"});
      writeFileSync("../pricing-preview-"+width+".png",Buffer.from(image.data,"base64"));
    }
  }
  let checks=0;
  const sizes=[320,375,390,767,768,1023,1024,1280,1366,1439,1440,1920,2560].map(w=>[w,1]);
  for(const scale of [.8,.9,1,1.25,1.5]) sizes.push([Math.round(1280/scale),scale]);
  for(const [width,scale] of sizes){
    await resize(width,Math.round(900/scale),scale);
    const result=await run(`(async()=>{
      const section=document.querySelector("#pricing");
      const cards=[...section.querySelectorAll("article")];
      const selector=section.querySelector("select");
      const expected=innerWidth>=1440?5:innerWidth>=1024?3:innerWidth>=768?2:1;
      const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      let baseline;
      const issues=new Set();
      const plans=${JSON.stringify(plans)};
      const rates=${JSON.stringify(rates)};
      const catalog=${JSON.stringify(catalog)};
      if(selector.options.length!==Object.keys(rates).length) issues.add("Missing currencies");
      cards.forEach((card,i)=>{
        const p=plans[i], link=card.querySelector("a");
        if(card.querySelectorAll("li").length!==p.features.length+p.limitations.length) issues.add("Feature count");
        if(p.customPricing ? link.protocol!=="mailto:" : link.search!=="?plan="+p.key) issues.add("Plan link");
      });
      for(const option of selector.options){
        selector.value=option.value;
        selector.dispatchEvent(new Event("change",{bubbles:true}));
        for(const period of ["monthly","annual"]){
          section.querySelector('input[value="'+period+'"]').click();
          await frame();
          const code=option.value;
          if(localStorage.getItem("gavox.displayCurrency")!==code) issues.add("Preference "+code);
          cards.forEach((card,i)=>{
            const p=plans[i];
            if(p.customPricing) return;
            const annual=period==="annual" && !p.isTrial;
            const amount=annual?p.yearlyPrice:p.price;
            const minor=catalog[p.key][code]?.[annual?"yearly":"monthly"] ?? amount*rates[code]/rates[p.currency];
            const expected=new Intl.NumberFormat(code==="INR"?"en-IN":"en-US",{style:"currency",currency:code})
              .format(minor/100/(annual?12:1)).replace(/[.]00$/,"");
            const shown=card.querySelector("p + div span").textContent;
            if(shown!==expected) issues.add(code+" "+p.key+" "+shown+" expected "+expected);
          });
          const rects=cards.map(c=>c.getBoundingClientRect());
          const buttons=cards.map(c=>c.querySelector("a").offsetTop);
          const dims=JSON.stringify(cards.map((c,i)=>[c.offsetHeight,buttons[i],c.querySelector("ul").offsetTop]));
          if(!baseline) baseline=dims;
          if(dims!==baseline) issues.add("Shift "+option.value+" "+period+" "+dims+" vs "+baseline);
          if(document.documentElement.scrollWidth>document.documentElement.clientWidth+1) {
            const limit=document.documentElement.clientWidth;
            const offenders=[...document.querySelectorAll('body *')].filter(el=>{
              if(el.getBoundingClientRect().right<=limit+1 || el.closest('svg'))return false;
              for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).overflowX!=="visible")return false;
              return true;
            }).slice(0,3).map(el=>[el.tagName,String(el.className).slice(0,70),el.closest("section")?.id]);
            issues.add("Page overflow "+(document.documentElement.scrollWidth-limit)+" "+JSON.stringify(offenders));
          }
          if(rects.filter(r=>Math.abs(r.top-rects[0].top)<1).length!==expected) issues.add("Column count");
          for(let i=0;i<cards.length;i++){
            const r=rects[i], first=i-i%expected;
            if(Math.abs(r.height-rects[first].height)>1 || buttons[i]!==buttons[first]) issues.add("Row alignment");
            if(i%expected && r.left<rects[i-1].right) issues.add("Overlap");
            if(i>=expected && r.top<rects[i-expected].bottom) issues.add("Row overlap");
            if(Math.abs(r.width-rects[0].width)>1 || r.width<239) issues.add("Card width "+r.width);
            if([...cards[i].querySelectorAll("span:not(.sr-only),li,a"),cards[i]].some(n=>n.clientWidth && n.scrollWidth>n.clientWidth+1)) issues.add("Overflow "+i+" "+option.value+" "+cards[i].innerText.slice(0,85));
          }
          const last=rects[4], first=rects[4-4%expected];
          if(Math.abs(first.left+last.right-document.documentElement.clientWidth)>2) issues.add("Centering");
        }
      }
      return {issues:[...issues].slice(0,3),count:selector.options.length*2,baseline};
    })()`);
    if(!result || result.issues.length) throw Error("Width "+width+" scale "+scale+": "+JSON.stringify(result));
    console.log(width,scale,"passed");
    checks+=result.count;
  }
  console.log("Pricing combinations passed",checks);
}
