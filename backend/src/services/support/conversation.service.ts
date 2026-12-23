import { ForbiddenException } from '#app/utils/http-exceptions.js';
import type { EncryptionService } from '#app/services/security/encryption.service.js';
import type { ChatMessage } from '#app/services/ai/llm/llm-provider.interface.js';

export interface Scope {
  role:string;
  permissions:ReadonlySet<string>;
  userId?:string;
  organizationId?:string;
  sessionId?:string;
}
interface State { plan?:string; topic?:string; language?:import("./dialogue.js").Language; pending?: "missing"|"resolved"|"login" }
interface History extends State { owner:string; expires:number; turns:ChatMessage[] }

// Only the current tab holds the encrypted continuation. No transcript database or shared cache.
export class ConversationService {
  constructor(private readonly encryption:EncryptionService){}
  private owner(s:Scope){
    return JSON.stringify(['support-v2',s.role,s.userId,s.organizationId,s.sessionId,[...s.permissions].sort()]);
  }
  read(scope:Scope, token?:string):ChatMessage[] {
    return this.restore(scope,token).turns;
  }
  restore(scope:Scope,token?:string):State & {turns:ChatMessage[]} {
    if(!token) return {turns:[]};
    try {
      const value=this.encryption.decryptJson<History>(token);
      if(value.owner===this.owner(scope)) return value.expires>Date.now()?value:{turns:[]};
    } catch { /* All invalid continuations have the same public result. */ }
    throw new ForbiddenException('Conversation expired. Clear this conversation to start again.');
  }
  save(scope:Scope, history:ChatMessage[], question:string, reply:string,state:State={}) {
    const turns=[...history,{role:'user',content:question.slice(0,450)},{role:'assistant',content:reply.slice(0,650)}].slice(-6);
    return this.encryption.encryptJson({...state,owner:this.owner(scope),expires:Date.now()+30*60_000,turns});
  }
}
