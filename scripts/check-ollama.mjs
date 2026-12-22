// Build the backend first. Only --live reads secrets or sends an external request.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {ChatbotService} from '../backend/dist/services/support/chatbot.service.js';
import {OllamaService} from '../backend/dist/services/ai/llm/ollama.service.js';

const settings={LLM_PROVIDER:'ollama',OLLAMA_BASE_URL:'https://ollama.com',OLLAMA_MODEL:'test',OLLAMA_API_KEY:'fixture',LLM_TIMEOUT_MS:1000};
const config=values=>({get:key=>values[key]});
async function reply(client) {
  let text='';
  for await(const part of client.chatStream({
    messages:[{role:'system',content:'You are a support assistant. Use the supplied guide only. Guide: Check the spam folder for a delayed verification email.'},
      {role:'user',content:'What should I check for a missing verification email? Answer in a single sentence.'}],
    maxTokens:80,temperature:0.1,
  })) text+=part;
  return text;
}
if(process.argv.includes('--live')){
  const env=parseEnv(await readFile(new URL('../backend/.env',import.meta.url),'utf8'));
  const values={};
  for(const name of Object.keys(settings)) values[name]=process.env[name]??env[name];
  values.LLM_PROVIDER??='ollama';
  values.LLM_TIMEOUT_MS=Number(values.LLM_TIMEOUT_MS||35000);
  const service=new OllamaService(config(values));
  if(!await service.listed()){
    console.error('Cannot verify configured cloud model. Check origin, key, network and model tag.');
    process.exitCode=1;
  }else{
    console.log('Configured model listed.');
    try{
      const answer=await reply(service);
      assert.ok(service.available && /spam/i.test(answer));
      console.log('Authenticated support stream passed.');
    }catch(e){
      if(e.status===402){
        console.error('Ollama Cloud HTTP 402. Check inference credits for the account behind OLLAMA_API_KEY at https://ollama.com/settings and rerun this check after restoring access.');
      }else{
        console.error('Support inference failed.',Number.isInteger(e.status)?'HTTP '+e.status:'Invalid response');
      }
      process.exitCode=1;
    }
  }
}else{
  const lines=[{message:{content:'Check '}},{message:{content:'spam.'},done:true}].map(x=>JSON.stringify(x)).join('\n');
  let calls=0;
  const client=new OllamaService(config(settings),async(url,init)=>{
    calls++;
    assert.equal(init.headers.get('Authorization'),'Bearer fixture');
    assert.equal(init.redirect,'error');
    if(url==='https://ollama.com/api/tags')return Response.json({models:[{name:'test'}]});
    assert.equal(url,'https://ollama.com/api/chat');
    assert.equal(JSON.parse(init.body).stream,true);
    return new Response(lines);
  });
  assert.ok(await client.listed());
  assert.equal(client.available,false);
  assert.equal(await reply(client),'Check spam.');
  assert.ok(client.available);
  for(const invalid of [{OLLAMA_API_KEY:''},{OLLAMA_BASE_URL:'https://ollama.com.example.org'}]){
    const disabled=new OllamaService(config({...settings,...invalid}),async()=>{calls++;throw Error()});
    assert.equal(await disabled.listed(),false);
    await assert.rejects(reply(disabled));
  }
  assert.equal(calls,2);
  for(const status of [401,402,403,429,503]){
    const failed=new OllamaService(config(settings),async()=>new Response('private error',{status}));
    await assert.rejects(reply(failed),e=>e.status===status&&!e.message.includes('private'));
    assert.equal(failed.available,false);
    assert.equal(failed.coolingDown,true);
    await assert.rejects(reply(failed),{code:'DISABLED'});
    assert.equal(await failed.listed(),false);
  }
  // Simulate an account running out of credits, then recovering after cooldown.
  let requests=0;
  const cloud=new OllamaService(config(settings),async url=>{
    if(url==='https://ollama.com/api/tags')return Response.json({models:[{name:'test'}]});
    requests++;
    return requests===1?new Response(null,{status:402}):new Response(lines);
  });
  const support=new ChatbotService({services:{
    ollamaService:cloud,encryptionService:{encryptJson:JSON.stringify},
    rateLimitStorage:{increment:async()=>({isBlocked:false})},
  }});
  const ask=async()=>{
    let text='',result;
    await support.answer({message:'OTP not received',language:'en'},{role:'visitor',permissions:new Set()},
      new AbortController().signal,event=>{
        if(event.reset)text='';
        if(event.delta)text+=event.delta;
        if(event.done)result=event;
      });
    return {...result,text};
  };
  const fallback=await ask();
  assert.equal(fallback.source,'guide');
  assert.equal(fallback.retryable,false);
  assert.match(fallback.text,/resend timer/);
  assert.equal((await ask()).source,'guide');
  assert.equal(requests,1);
  const now=Date.now;
  try{
    Date.now=()=>now()+61000;
    assert.equal((await ask()).source,'ai');
    assert.equal(requests,2);
  }finally{Date.now=now;}
  const broken=new OllamaService(config(settings),async()=>new Response(lines.split('\n')[0]));
  await assert.rejects(reply(broken),{code:'BAD_RESPONSE'});
  console.log('Cloud authentication, streaming, isolation and failure checks passed.');
}
