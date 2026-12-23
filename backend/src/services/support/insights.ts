import { randomUUID } from 'node:crypto';
import type {Container} from '#app/container/index.js';
import type {Scope} from './conversation.service.js';
import { ForbiddenException } from '#app/utils/http-exceptions.js';

function owner(s:Scope){
  return JSON.stringify([s.role,s.organizationId,s.userId,s.sessionId]);
}
export class Insights {
  constructor(private readonly app:Container){}
  async record(scope:Scope,topic:string,question:string,source:string,unresolved:boolean,elapsed:number){
    // Only canonical public questions are retained, never a transcript or an identifier.
    const id=randomUUID();
    await this.app.prisma.$executeRaw`INSERT INTO support_events(id,topic,question,source,unresolved,elapsed_ms)
      VALUES (${id}::uuid,${topic},${question},${source},${unresolved},${elapsed})`;
    return this.app.services.encryptionService.encryptJson({feedback:id,owner:owner(scope),until:Date.now()+1800000});
  }
  async rate(scope:Scope,token:string,helpful:boolean,note?:string){
    const cipher=this.app.services.encryptionService;
    const denied=new ForbiddenException('Invalid or expired feedback link.');
    let value;
    try{value=cipher.decryptJson<{feedback:string;owner:string;until:number}>(token);}catch{throw denied;}
    if(!value.feedback||value.owner!==owner(scope)||!(value.until>Date.now()))throw denied;
    const comment=note?cipher.encrypt(note):null;
    const changed=await this.app.prisma.$executeRaw`UPDATE support_events SET helpful=${helpful},comment=${comment}
      WHERE id=${value.feedback}::uuid AND helpful IS NULL`;
    if(!changed)throw denied;
  }
  async report(){
    const db=this.app.prisma;
    const stats=await db.$queryRaw`SELECT topic,question,source,count(*)::int AS requests,
      count(*) FILTER (WHERE unresolved OR helpful=false)::int AS unresolved,
      count(*) FILTER (WHERE helpful=false)::int AS negative,
      count(*) FILTER (WHERE helpful=true)::int AS positive,round(avg(elapsed_ms))::int AS latency
      FROM support_events WHERE created_at>now()-interval '30 days'
      GROUP BY topic,question,source ORDER BY requests DESC LIMIT 300`;
    const reviews=await db.$queryRaw<{question:string;comment:string;helpful:boolean}[]>
      `SELECT question,comment,helpful FROM support_events WHERE comment IS NOT NULL
      AND created_at>now()-interval '30 days' ORDER BY created_at DESC LIMIT 50`;
    const articles=await db.$queryRaw`SELECT id,question,answer,reviewer IS NOT NULL AS approved
      FROM support_articles ORDER BY created_at DESC LIMIT 100`;
    return {stats,articles,reviews:reviews.map(r=>({...r,comment:this.app.services.encryptionService.decrypt(r.comment)}))};
  }
}