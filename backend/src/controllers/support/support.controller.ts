import {Insights} from '#app/services/support/insights.js';
import {embed} from '#app/services/support/retrieval.js';
import {injection} from '#app/services/support/chatbot.service.js';
import {sensitive} from '#app/dto/support/support.dto.js';
import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import { chatDto, parse, ticketDto, updateDto } from '#app/dto/support/support.dto.js';
import { currentUser } from '#app/helpers/request.js';
import { ForbiddenException } from '#app/utils/http-exceptions.js';
import type { Container } from '#app/container/index.js';
import { ChatbotService } from '#app/services/support/chatbot.service.js';
import type { Scope } from '#app/services/support/conversation.service.js';
import { TicketService } from '#app/services/support/ticket.service.js';

export class SupportController {
  private readonly chat:ChatbotService;
  private readonly tickets:TicketService;
  constructor(private readonly app:Container){
    this.chat=new ChatbotService(app);
    this.tickets=new TicketService(app);
  }
  private readonly administrators = new WeakSet<Request>();
  admin:RequestHandler=async(req,_res,next)=>{
    if(req.apiKey) throw new ForbiddenException('A platform session is required.');
    await this.app.services.platformService.assertAdmin(currentUser(req).id);
    this.administrators.add(req);
    next();
  };
  private scope(req:Request):Scope{
    if(req.apiKey) throw new ForbiddenException('A browser session is required.');
    if(!req.user) return {role:'visitor',permissions:new Set()};
    const {id,sessionId}=currentUser(req);
    const member=req.membership;
    if(!member && !this.administrators.has(req)) throw new ForbiddenException("Membership required.");
    return {userId:id,sessionId,role:member?.role??'SUPER_ADMIN',organizationId:member?.organizationId,
      permissions:member?.permissions??new Set()};
  }
  feedback:RequestHandler=async(req,res)=>{
    const data=parse(z.strictObject({token:z.string().max(3000),helpful:z.boolean(),
      note:z.string().trim().max(500).refine(v=>!sensitive.test(v)&&!/@|https?:/i.test(v)).optional()}),req.body);
    await new Insights(this.app).rate(this.scope(req),data.token,data.helpful,data.note);
    res.sendStatus(204);
  };
  insights:RequestHandler=async(_req,res)=>{res.json(await new Insights(this.app).report());};
  propose:RequestHandler=async(req,res)=>{
    const publicText=z.string().trim().min(5).refine(v=>!sensitive.test(v)&&!injection.test(v)&&
      !/https?:|@|[<>$₹]|\b(?:pricing|price|discount|credits|INR|USD|subscription)\b/i.test(v));
    const {question,answer}=parse(z.strictObject({question:z.string().max(200).pipe(publicText),
      answer:z.string().max(800).pipe(publicText)}),req.body);
    const vector=JSON.stringify(embed(question));
    await this.app.prisma.$executeRaw`INSERT INTO support_articles(question,answer,embedding,author)
      VALUES (${question},${answer},${vector}::vector,${currentUser(req).id})`;
    res.sendStatus(201);
  };
  review:RequestHandler=async(req,res)=>{
    const id=parse(z.uuid(),req.params.id);
    const {approved}=parse(z.strictObject({approved:z.boolean()}),req.body);
    await this.app.prisma.$executeRaw`UPDATE support_articles SET reviewer=${approved?currentUser(req).id:null}
      WHERE id=${id}::uuid`;
    res.sendStatus(204);
  };
  status:RequestHandler=async(_req,res)=>{res.json({ready:await this.chat.provider.ready()});};
  message:RequestHandler=async(req,res)=>{
    const input=parse(chatDto,req.body);
    if(req.query.currency!==undefined) input.currency=parse(chatDto.shape.currency,req.query.currency);
    const scope=this.scope(req);
    const cancel=new AbortController();
    res.on('close',()=>cancel.abort());
    res.set({'Content-Type':'application/x-ndjson; charset=utf-8','X-Accel-Buffering':'no'});
    await this.chat.answer(input,scope,cancel.signal,event=>{
      if(!cancel.signal.aborted) res.write(JSON.stringify(event)+'\n');
    });
    res.end();
  };
  create:RequestHandler=async(req,res)=>{
    const ticket=await this.tickets.create(parse(ticketDto,req.body),this.scope(req),req.file);
    res.status(201).json(ticket);
  };
  list:RequestHandler=async(req,res)=>{
    const cursor=parse(z.uuid().optional(),req.query.cursor);
    const status=parse(z.enum(['OPEN','IN_PROGRESS','RESOLVED']).optional(),req.query.status);
    res.json(await this.tickets.list(cursor,status));
  };
  get:RequestHandler=async(req,res)=>{res.json(await this.tickets.get(parse(z.uuid(),req.params.id)));};
  update:RequestHandler=async(req,res)=>{
    const {status}=parse(updateDto,req.body);
    res.json(await this.tickets.update(parse(z.uuid(),req.params.id),status));
  };
}
