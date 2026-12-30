// Explicit Windows development provisioning. This script is never imported by the API.
import { cpus, freemem, homedir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync, statfsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
if (process.env.NODE_ENV === 'production' || process.platform !== 'win32') throw Error('Local Windows only');
const exe = join(process.env.LOCALAPPDATA,'Programs/Ollama/ollama.exe');
const progress = join(process.env.TEMP,'gavox-pull.txt');
const host = 'http://127.0.0.1:11434';
const mib = () => Math.round(freemem()/1048576);
const cpu = () => cpus().reduce(([idle,total],{times}) =>
  [idle+times.idle,total+Object.values(times).reduce((a,b)=>a+b,0)],[0,0]);
async function api(path, body) {
  const r = await fetch(host+'/api/'+path, { signal: AbortSignal.timeout(180000),
    method: body ? 'POST' : 'GET', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
  if(!r.ok) throw Error(path+' HTTP '+r.status);
  return body?.stream ? r : r.json();
}
async function pull(model) {
  for(let i=0;i<5;i++){
    const proc=spawn(exe,['pull',model],{windowsHide:true, env:{...process.env,OLLAMA_HOST:host}});
    let last='',stamp=0;
    const log = data => {
      last=stripVTControlCharacters(data.toString()).trim().replace(/https?:\S+/g,'[registry]').slice(-300);
      if(Date.now()-stamp>5000){writeFileSync(progress,model+' '+last); stamp=Date.now();}
    };
    proc.stderr.on('data',log);
    proc.stdout.on('data',log);
    const code=await new Promise((resolve,reject)=>proc.once('error',reject).once('close',resolve));
    if(code===0) return;
    console.warn(model,'pull failed',last.replace(/https?:\S+/g,'[registry]'));
    await wait(15000);
  }
  throw Error('Pull retries exhausted');
}
for(const model of ['llama3.2:3b','qwen2.5:3b','deepseek-r1:1.5b']){
  const disk=statfsSync(homedir());
  if(disk.bavail*disk.bsize<6e9) throw Error('Low disk');
  if((await api('ps')).models.length) throw Error('Inference server in use');
  if(!(await api('tags')).models.some(x=>x.name===model)) await pull(model);
  console.log(model,'installed',mib());
  if(mib()<3500) throw Error('Insufficient free RAM for safe testing');
  const start=performance.now(), [idle,total]=cpu();
  let first,reply='',minMiB=mib();
  const sample=setInterval(()=>{ minMiB=Math.min(minMiB,mib()); },500);
  try {
    const deep = model==='deepseek-r1:1.5b';
    const response=await api(deep?'generate':'chat',{model,stream:true,think:false,keep_alive:'2m',
      ...(deep ? {raw:true,prompt:'<\uFF5CUser\uFF5C>Greet a customer in one short sentence.<\uFF5CAssistant\uFF5C><think>\n\n</think>\n\n'} :
        {messages:[{role:'user',content:'In one short sentence, say hello and ask a customer how you can help.'}]}),
      options:{num_ctx:2048,num_thread:2,num_predict:96,temperature:0.3}});
    let done=false;
    for await(const line of createInterface({input: (await import('node:stream')).Readable.fromWeb(response.body)})){
      const chunk=JSON.parse(line);
      if(chunk.error) throw Error(chunk.error);
      const content=chunk.message?.content??chunk.response;
      if(content){first??=Math.round(performance.now()-start); reply+=content;}
      done=chunk.done;
    }
    const [endIdle,endTotal]=cpu(), resident=(await api('ps')).models;
    console.log({model,first,ms:Math.round(performance.now()-start),minMiB,cpuPercent:Math.round(100*(1-(endIdle-idle)/(endTotal-total))),resident:resident.map(m=>[m.name,m.size,m.context_length]),reply});
    if(!done||!reply.trim()||resident.length!==1||resident[0].name!==model) throw Error('Model check failed');
  } finally {
    clearInterval(sample);
    if((await api('ps')).models.some(x=>x.name===model)){
      await api('generate',{model,keep_alive:0});
      for(let i=0;i<30&&(await api('ps')).models.length;i++) await wait(1000);
    }
  }
}
