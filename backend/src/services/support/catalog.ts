import type {Container} from '#app/container/index.js';
import {catalog,exchangeRates,pricingSchema} from '../billing/display-pricing.js';

export async function offers(app:Container,question:string,previous:string|undefined,trial:boolean,
  currency:string|undefined,labels:readonly string[]){
  const {plans}=await app.services.subscriptionService.plans();
  const named=plans.filter(p=>{
    if(p.key==='business'&&/\b(my|our|small|your|a) business\b(?! plan)/.test(question))return false;
    return question.includes(p.name.toLowerCase())||question.split(' ').includes(p.key.toLowerCase());
  });
  const selected=trial?plans.filter(p=>p.isTrial):named.length?named:
    previous&&!/all plans|compare|other plans/.test(question)?plans.filter(p=>p.key===previous):plans;
  if(!selected.length)throw Error('No active offer');
  const config=currency?await app.prisma.displayPricing.findUnique({where:{id:1}}):null;
  const display=pricingSchema.safeParse({...config?.settings as object,version:config?.version});
  const settings=display.success?display.data:undefined;
  const prices=catalog();
  const rows=await Promise.all(selected.map(async p=>{
    const code=settings?.enabled.find(c=>c===currency)??p.currency;
    const money=(n:number,c:string)=>new Intl.NumberFormat(c==='INR'?'en-IN':'en-US',
      {style:'currency',currency:c,minimumFractionDigits:0}).format(n);
    async function amount(cycle:'monthly'|'yearly',minor:number){
      const actual=money(minor/100,p.currency);
      const fixed=settings?.prices[[code,p.key,cycle].join('.')];
      const local=code==='USD'||code==='INR'?prices[p.key]?.[code]?.[cycle]:undefined;
      const value=fixed??(local!=null?local/100:code===p.currency||!minor?minor/100:undefined);
      const fx=value==null?(await exchangeRates())?.rates:undefined;
      const estimate=value??(fx?minor/100*fx[code]!/fx[p.currency]!:NaN);
      if(!Number.isFinite(estimate))return actual;
      const formatted=money(estimate,code);
      return formatted===actual?actual:(value==null?'≈ ':'')+formatted+' ('+actual+' checkout)';
    }
    const cost=p.customPricing?labels[5]:p.isTrial?await amount('monthly',p.price)+' / '+p.trialDays+' '+labels[3]:
      await amount('monthly',p.price)+' / '+labels[1]+' · '+await amount('yearly',p.yearlyPrice)+' / '+labels[2];
    const saving=!p.customPricing&&!p.isTrial&&p.price>0&&p.yearlyPrice<p.price*12?
      ' (−'+Number(((1-p.yearlyPrice/(12*p.price))*100).toFixed(1))+'% '+p.currency+')':'';
    const details=selected.length<=2&&Array.isArray(p.features)?p.features.filter(f=>typeof f==='string').join(' · '):'';
    return p.name+': '+cost+saving+'\n'+p.credits.toLocaleString('en-IN')+(p.customPricing?'+':'')+' '+labels[4]+(details?'\n'+details:'');
  }));
  return {rows,plan:selected.length===1?selected[0]?.key:undefined};
}
