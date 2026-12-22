import type { Container } from '#app/container/index.js';
import type { TicketInput } from '#app/dto/support/support.dto.js';
import { BadRequestException } from '#app/utils/http-exceptions.js';
import type { Scope } from './conversation.service.js';

const fields={id:true,priority:true,category:true,status:true,createdAt:true,updatedAt:true} as const;
type Details=Pick<TicketInput,'name'|'email'|'subject'|'description'>;
export class TicketService {
  constructor(private readonly app:Container){}
  async create(data:TicketInput,scope:Scope,file?:Express.Multer.File){
    const {name,email,subject,description,priority,category,requestId}=data;
    const {prisma,services,mail}=this.app;
    let screenshot:string|undefined;
    if(file){
      const b=file.buffer;
      const png=b.length>32 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) && b.subarray(12,16).toString()==='IHDR'
        && b.readUInt32BE(16)>0 && b.readUInt32BE(20)>0 && b.readUInt32BE(16)*b.readUInt32BE(20)<=16000000
        && b.subarray(-8,-4).toString()==='IEND';
      if(!png || file.mimetype!=='image/png') throw new BadRequestException('Attach a valid PNG screenshot.');
      screenshot=services.encryptionService.encrypt(b.toString('base64'));
    }
    // The random submission ID also prevents double clicks/retries creating a second ticket.
    const ticket=await prisma.supportTicket.create({data:{
      id:requestId,organizationId:scope.organizationId,userId:scope.userId,priority,category,
      details:services.encryptionService.encryptJson({name,email,subject,description}),screenshot,
    },select:fields});
    let emailed=false;
    try{
      await mail.send({kind:'support-receipt',to:email,subject:'GAVOX AI support request received',
        text:'Your support ticket '+ticket.id+' has been created. Status: '+ticket.status+'. Never send passwords, verification codes or card details.'});
      emailed=true;
    }catch{ /* A failed receipt must not roll back or duplicate a saved ticket. */ }
    return {...ticket,emailed};
  }
  async list(cursor?:string){
    const rows=await this.app.prisma.supportTicket.findMany({
      select:{...fields,details:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:21,
      ...(cursor?{cursor:{id:cursor},skip:1}:{}),
    });
    const tickets=rows.slice(0,20).map(({details,...ticket})=>({
      ...ticket,subject:this.app.services.encryptionService.decryptJson<Details>(details).subject,
    }));
    return {tickets,next:rows.length>20?tickets.at(-1)?.id:null};
  }
  async get(id:string){
    const {details,screenshot,...ticket}=await this.app.prisma.supportTicket.findUniqueOrThrow({where:{id}});
    const crypto=this.app.services.encryptionService;
    return {...ticket,...crypto.decryptJson<Details>(details),screenshot:screenshot?crypto.decrypt(screenshot):null};
  }
  update(id:string,status:string){
    return this.app.prisma.supportTicket.update({where:{id},data:{status},select:fields});
  }
}
