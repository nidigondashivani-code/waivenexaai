import { Router, type RequestHandler } from 'express';
import { SupportController } from '#app/controllers/support/support.controller.js';
import type { Container } from '#app/container/index.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { uploadFile } from '#app/middleware/upload.middleware.js';

export function supportRoutes(app:Container,g:RouteGuards){
  const router=Router();
  const c=new SupportController(app);
  const admin=[g.authenticate,c.admin];
  const upload=uploadFile('screenshot',{limits:{fileSize:1048576,files:1,fields:8,fieldSize:12500,parts:10}});
  router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  router.get('/status',g.rateLimit('support.status'),c.status);
  function mount(prefix:string,...guards:RequestHandler[]){
    router.post(prefix+'/feedback',g.rateLimit('support.feedback'),...guards,c.feedback);
    router.post(prefix+'/chat',g.llmRateLimit('support.chat'),...guards,c.message);
    router.post(prefix+'/tickets',g.authRateLimit('support.create'),...guards,upload,c.create);
  }
  mount('/public');
  mount('/member',g.authenticate,g.requireRoles('MEMBER'));
  mount('/platform',...admin);
  router.get('/insights',g.rateLimit('support.insights'),...admin,c.insights);
  router.post('/articles',g.rateLimit('support.propose'),...admin,c.propose);
  router.patch('/articles/:id',g.rateLimit('support.review'),...admin,c.review);
  router.get('/tickets',g.rateLimit('support.list'),...admin,c.list);
  router.get('/tickets/:id',g.rateLimit('support.details'),...admin,c.get);
  router.patch('/tickets/:id',g.rateLimit('support.update'),...admin,c.update);
  return router;
}
