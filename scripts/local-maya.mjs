import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { hashPassword } from '../backend/dist/utils/password/password-hash.js';
import { lightweight, defaultModel, development } from '../backend/dist/services/ai/llm/voice-models.js';
import { OllamaProvider } from '../backend/dist/services/ai/llm/ollama.provider.js';

export async function maya(app) {
  if(!development || process.env.WAVENEXA_EMBEDDED!=='1') throw Error('Embedded development only');
  const {prisma,services}=app.container;
  const email='maya-owner@example.invalid', slug='maya-development';
  let owner=await prisma.user.findUnique({where:{email}});
  if(!owner) {
    const password=randomBytes(24).toString('base64url')+'a1!A';
    const passwordHash=await hashPassword(password);
    await writeFile('.local-data/voice-dev/maya-login.txt',email+'\n'+password+'\n',{flag:'wx',mode:0o600});
    owner=await prisma.$transaction(async tx=>{
      const user=await tx.user.create({data:{name:'Maya Developer',email,emailVerifiedAt:new Date(),passwordHash}});
      const org=await tx.organization.create({data:{name:'GAVOX AI Development',slug}});
      await tx.department.create({data:{organizationId:org.id,name:'Customer Support'}});
      await tx.membership.create({data:{organizationId:org.id,userId:user.id,role:'OWNER'}});
      return user;
    });
  }
  const {id:organizationId}=await prisma.organization.findUniqueOrThrow({where:{slug}});
  const department=await prisma.department.findFirstOrThrow({where:{organizationId,name:'Customer Support'}});
  const session=await services.authService.startSession(owner,{},false);
  const registry=services.llmService.models;
  for(const id of lightweight){
    if(!await prisma.voiceModelAccess.findUnique({where:{organizationId_modelId:{organizationId,modelId:id}}}))
      await registry.change({organizationId,id,enabled:true,dailyLimit:100},owner.id);
  }
  const request=async(path,body)=>{
    const response=await fetch(app.url+'/api/v1/organizations/'+organizationId+'/voice'+path,{
      headers:{Authorization:'Bearer '+session.body.accessToken,'Content-Type':'application/json'},
      method:body?'POST':'GET',body:JSON.stringify(body),signal:AbortSignal.timeout(150000)});
    if(!response.ok){
      const data=await response.json();
      throw Error(path+' '+response.status+' '+data.code+' '+data.message);
    }
    return path.endsWith('/stream')?response:response.json();
  };
  const list=await request('/agents?page=1&pageSize=100');
  const existing=list.items.find(a=>a.name==='Maya'&&a.departmentId===department.id);
  const agent=existing?await request('/agents/'+existing.id):await request('/agents',{
    name:'Maya',role:'Customer Support Executive',template:'support',departmentId:department.id,wizardStep:3,
    personality:{preset:'friendly',traits:[],instructions:'You are Maya, a friendly customer support executive at GAVOX AI. Respond politely, clearly and briefly. Remember information shared during the conversation.',
      greeting:'Hello, I am Maya. How can I help you?',modelConfig:defaultModel},
    languages:{primary:'en-US',secondary:[],autoDetect:false,translation:false},
    memory:{conversation:true,customer:false,organization:false,retentionDays:30}
  });
  console.log('Maya',agent.id,agent.personality.modelConfig,agent.languages.primary,'voice profile',!!agent.voiceProfileId);
  console.log((await request('/agents/models')).map(m=>[m.id,m.status]));
  if(process.argv.includes('--test-analysis')) {
    const started=Date.now();
    const review=await services.voiceAgentBrainService.analyze({organizationId,userId:owner.id},agent.id,[
      {speaker:'caller',text:'Please reset my password.'},
      {speaker:'agent',text:'I sent a reset link.'},
      {speaker:'caller',text:'It worked, thanks.'}
    ],AbortSignal.timeout(90000));
    console.log('DeepSeek analysis',Date.now()-started,review);
  }
  if(!process.argv.includes('--test-maya')) return;
  if(agent.personality.modelConfig.model!==lightweight[0]||agent.personality.modelConfig.fallback) throw Error('Expected local Llama only');
  const history=[];
  for(const message of ['Hello, who are you?','What is your name?','My name is Rahul.','What is my name?','How can you help me?']){
    const start=Date.now();
    const response=await request('/agents/'+agent.id+'/respond/stream',{message,history,speak:false});
    let done=false,first;
    for await(const line of createInterface({input:Readable.fromWeb(response.body)})){
      const event=JSON.parse(line);
      if(event.type==='text') first??=Date.now()-start;
      if(event.type==='error') throw Error(event.code);
      if(event.type!=='done') continue;
      if(!first||event.llm.model!==lightweight[0]||!event.reply) throw Error('Missing streamed model output');
      console.log(message,event.reply,event.llm.model,first,Date.now()-start);
      history.push({role:'user',content:message},{role:'assistant',content:event.reply});
      done=true;
    }
    if(!done) throw Error('Incomplete response');
  }
  const voice={organizationId,agentId:agent.id,config:{...defaultModel,model:lightweight[1],fallback:lightweight[0]}};
  const attempts=[];
  const stream=registry.run({voice,messages:[{role:'user',content:'Say hello in one sentence.'}],maxTokens:32},voice,model=>{
    attempts.push(model);
    return new OllamaProvider({model,baseUrl:model===lightweight[0]?'http://127.0.0.1:11434':'http://127.0.0.1:1',timeoutMs:90000,keepAlive:'2m'});
  },true);
  let output='';
  for await(const delta of stream) output+=delta;
  if(attempts.length!==2||!output.trim()) throw Error('Fallback failed');
  console.log('Refused primary endpoint, fallback succeeded',attempts,output);
}
