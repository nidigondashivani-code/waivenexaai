// Opt-in LiveKit transport diagnostic using a prerecorded test WAV, never the computer's microphone.
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openPreview, previewFor } from '../backend/dist/services/voice/live-preview.js';
import { transcribe } from '../backend/dist/services/voice/local-audio.js';
if(process.env.NODE_ENV==='production'||!process.argv[2]) throw Error('Supply a non-sensitive WAV fixture for LiveKit');
const fixture=resolve(process.argv[2]);
await readFile(fixture);
const values=parseEnv(await readFile('backend/.env','utf8'));
for(const key of ['LIVEKIT_URL','LIVEKIT_API_SECRET','LIVEKIT_API_KEY']) if(values[key]) process.env[key]??=values[key];
Object.assign(process.env,{VOICE_STT:'whisper',VOICE_LOCAL_AUDIO:'false',WHISPER_MODEL:'base',WHISPER_URL:'http://127.0.0.1:8178'});
const tools=createRequire(resolve(process.env.BENCH_TOOLS,'package.json'));
const puppeteer=(await import(pathToFileURL(tools.resolve('puppeteer-core')))).default;
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true,args:[
  '--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+fixture+'%noloop',
  '--autoplay-policy=no-user-gesture-required','--disable-gpu']});
const abort=new AbortController();
const deadline=setTimeout(()=>abort.abort(),100000);
try {
  const dashboard=await browser.newPage();
  const response=await dashboard.goto('http://127.0.0.1:3001');
  if(!response?.ok() || new URL(dashboard.url()).origin!=='http://127.0.0.1:3001') throw Error('Local dashboard unavailable');
  console.log('GAVOX HTTP',response.status());
  await dashboard.close();
  const page=await browser.newPage();
  await page.setRequestInterception(true);
  const isolated='http://127.0.0.1:3001/rtc-diagnostic';
  const handle=req=>void (req.url()===isolated ? req.respond({contentType:'text/html',body:'<!doctype html><body></body>'}) : req.continue());
  page.on('request',handle);
  await page.goto(isolated);

  await page.addScriptTag({path:resolve('node_modules/livekit-client/dist/livekit-client.umd.js')});
  const caller={userId:randomUUID(),organizationId:randomUUID()}, agent=randomUUID();
  const info=await openPreview(caller,agent,abort.signal);
  const session=previewFor(caller,agent,info.id);
  console.log('Agent joined, microphone subscription enabled',info.local);
  console.log(await page.evaluate(async ({url,token})=>{
    const room=window.room=new LivekitClient.Room();
    room.on('trackSubscribed',track=>{document.body.appendChild(track.attach());window.audioTrack=track;});
    await room.connect(url,token);
    await room.localParticipant.setMicrophoneEnabled(true,{echoCancellation:false,noiseSuppression:false,autoGainControl:false});
    return Array.from(room.remoteParticipants.keys());
  },info));
  await wait(10800);
  const bytes=Buffer.concat(session.frames.splice(0));
  console.log('Received PCM bytes',bytes.length);
  const start=Date.now();
  console.log('Whisper',await transcribe(bytes,'en-US',abort.signal),Date.now()-start);
  const {AudioFrame}=await import('@livekit/rtc-node');
  session.busy=true;
  for(let offset=0;offset+320<=bytes.length;offset+=320){
    const samples=Int16Array.from({length:480},(_,i)=>bytes.readInt16LE(offset+2*Math.floor(i/3)));
    await session.source.captureFrame(new AudioFrame(samples,48000,1,480));
  }
  await session.source.waitForPlayout();
  const energy=await page.evaluate(async ()=>{
    const reports=await window.audioTrack?.receiver?.getStats();
    return Array.from(reports?.values()??[]).find(r=>r.type==='inbound-rtp')?.totalAudioEnergy;
  });
  console.log('Return audio energy',energy);
  if(!(energy>0)) throw Error('No return audio detected');
} catch(e) {
  console.error(e.name,e.code??'',String(e.message).replace(/(wss?:|https?:|eyJ).*/g,'[redacted]').slice(0,160));
  process.exitCode=1;
} finally {
  clearTimeout(deadline);
  abort.abort();
  await browser.close();
  await (await import('@livekit/rtc-node')).dispose();
}
