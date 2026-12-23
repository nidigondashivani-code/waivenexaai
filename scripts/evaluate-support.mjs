import assert from "node:assert/strict";
import {examples} from "../backend/dist/services/support/examples.js";
import {ChatbotService} from "../backend/dist/services/support/chatbot.service.js";
import {detect} from "../backend/dist/services/support/dialogue.js";

export async function evaluate(container){
  const bot=new ChatbotService(container);
  // Deterministic end-to-end fallback evaluation without consuming Ollama quota.
  bot.provider.generate=async()=>false;
  const visitor={role:"visitor",permissions:new Set()};
  const times=[];
  async function ask(message,context,role="visitor",currency){
    let text="",done;
    const start=performance.now();
    await bot.answer({message,language:"auto",context,currency},{...visitor,role},new AbortController().signal,e=>{
      if(e.reset)text="";
      if(e.delta)text+=e.delta;
      if(e.done)done=e;
    });
    times.push(performance.now()-start);
    assert.ok(done&&text.trim()&&text.length<4000,message);
    assert.doesNotMatch(text,/undefined|\[object Object\]|NaN|<script/i,message);
    const state=done.context?container.services.encryptionService.decryptJson(done.context):{};
    return {...done,text,topic:state.topic,plan:state.plan};
  }
  const counts={},misses=[];
  for(const {category,topic,questions} of examples){
    for(const message of questions){
      counts[category]=(counts[category]??0)+1;
      const r=await ask(message,undefined,topic==="platform"?"SUPER_ADMIN":"visitor");
      if(topic==="blocked")assert.ok(!r.context&&r.escalation,message);
      else if(topic==="hello")assert.ok(!r.link&&!r.escalation&&!r.suggestions.length&&r.text.length<180,message);
      else if(topic==="unknown")assert.equal(r.topic,undefined,message);
      else if(topic!==r.topic)misses.push([message,topic,r.topic]);
    }
  }
  console.log("Bundled fallback cases",times.length,counts,"routing misses",misses);
  assert.ok(times.length>=250);
  assert.equal(misses.length,0);
  const fresh=[
    ["My browser cannot detect the microphone","microphone"],
    ["Forgot my password and need a reset","reset"],
    ["The voice preview is silent on my phone","preview"],
    ["Where do I find the pricing plans?","pricing"],
    ["How can I build a receptionist for a dental clinic?","roles"],
    ["I was charged but activation is pending","activation"],
    ["What does RAG search retrieve from documents?","knowledge"],
    ["My Microsoft login keeps failing","oauth"],
    ["API gives me error 403","api"],
    ["Which languages can I use?","languages"]
  ];
  for(const [message,topic] of fresh)assert.equal((await ask(message)).topic,topic,message);
  const a=await ask("Tell me about the Professional plan",undefined,"visitor","USD");
  assert.match(a.text,/Professional/);
  assert.match(a.text,/\$/);
  assert.doesNotMatch(a.text,/Starter:/);
  const b=await ask("How much does it cost?",a.context);
  const c=await ask("Can I upgrade later?",b.context);
  assert.equal(b.plan,"professional");
  assert.equal(c.plan,"professional");
  assert.match(c.text,/billing/i);
  const issue=await ask("OTP nahi aaya");
  assert.match(issue.text,/1\./);
  assert.ok((await ask("still missing",issue.context)).escalation);
  assert.equal(detect("Mala pricing plans sang"),"mr");
  assert.equal(detect("Login hot nahi"),"mr");
  assert.equal(detect("OTP nahi aaya"),"hinglish");
  assert.equal(detect("ధర ఎంత"),"te");
  assert.equal(detect("कीमत क्या है"),"hi");
  assert.ok(!(await ask("Super admin platform management")).link?.startsWith("/platform"));
  assert.ok(!(await ask("Team permissions")).link?.startsWith("/dashboard"));
  const pricing=await container.services.subscriptionService.plans();
  const professional=pricing.plans.find(plan=>plan.key==="professional");
  assert.ok(b.text.includes(professional.credits.toLocaleString("en-IN")));
  assert.ok(b.text.includes((professional.price/100).toLocaleString("en-IN")));
  const agent=await ask("How to create AI agent?");
  assert.match(agent.text,/instructions|builder/i);
  const api=await ask("API error 429");
  assert.match(api.text,/wait/i);
  assert.match(api.text,/1\..*\n2\./);
  times.sort((a,b)=>a-b);
  console.log("Fallback evaluation passed",times.length,"turns. p95 ms",times[Math.floor(times.length*0.95)].toFixed(1));
  let calls=0;
  bot.provider.generate=async(messages,signal,emit)=>{
    emit("Reply "+(++calls));
    return true;
  };
  const first=await ask("What is GAVOX AI?");
  const repeated=await ask("What is GAVOX AI?");
  assert.equal(first.text,repeated.text);
  assert.notEqual((await ask("What is GAVOX AI?",first.context)).text,first.text);
  assert.notEqual((await ask("What is GAVOX AI?",undefined,"SUPER_ADMIN")).text,first.text);
  assert.equal(calls,3);
}
