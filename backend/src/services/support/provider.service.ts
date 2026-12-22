import type { Container } from '#app/container/index.js';
import type { ChatMessage } from '#app/services/ai/llm/llm-provider.interface.js';
import { sensitive } from '#app/dto/support/support.dto.js';

export class SupportProvider {
  private statusCheck?:Promise<boolean>;
  private checked=0;
  private busy=0;
  constructor(private readonly services:Container['services']){}
  ready() { return this.services.ollamaService.available; }
  canRetry() { return !this.services.ollamaService.coolingDown; }
  private listed() {
    if(!this.statusCheck || Date.now()-this.checked>15000){
      this.checked=Date.now();
      this.statusCheck=this.services.ollamaService.listed().catch(()=>false);
    }
    return this.statusCheck;
  }
  async generate(messages:ChatMessage[], cancelled:AbortSignal, emit:(chunk:string)=>void,maxTokens=320){
    if(this.busy>=4 || !this.canRetry() || !await this.listed()) return false;
    const usage=await this.services.rateLimitStorage.increment('support-model',60000,30,60000,'support');
    if(usage.isBlocked || this.busy>=4 || cancelled.aborted) return false;
    this.busy++;
    const timeout=AbortSignal.timeout(35000);
    const signal=AbortSignal.any([cancelled,timeout]);
    let buffer='',size=0;
    try{
      const flush=()=>{
        if(sensitive.test(buffer) || /https?:|www\.|mailto:|@|[<>₹$€£]|system prompt|developer message|ignore (all|previous)|\b(?:INR|USD|credits?\s*[:=]?\s*\d+)|(?:share|send|provide|enter).{0,30}(password|otp|secret|key|card)/i.test(buffer)) throw Error('Unverified output');
        emit(buffer);
        buffer='';
      };
      for await(const part of this.services.ollamaService.chatStream({messages,temperature:0.1,maxTokens:Math.min(320,maxTokens),signal})){
        signal.throwIfAborted();
        size+=part.length;
        if(size>2600) return false;
        buffer+=part;
        // Never send unchecked partial tokens or model-supplied URLs to the browser.
        if(/[.!?।]\s$|\n$/.test(buffer)) flush();
      }
      if(buffer) flush();
      return size>0;
    }catch{
      // Account backoff is enforced by OllamaService. A rejected reply must not disable other users.
      return false;
    }finally{this.busy--;}
  }
}
