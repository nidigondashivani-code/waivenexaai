import { pricingSchema } from '#app/services/billing/display-pricing.js';

const valid = {version:0,base:'INR',enabled:['INR','JPY'],prices:{'INR.starter.monthly':29.99,'JPY.professional.yearly':5200}};
test('accepts regional prices in major units',()=>{
  expect(pricingSchema.parse(valid)).toEqual(valid);
});
test.each([
  {base:'EUR'}, {enabled:['INR','INR']}, {enabled:['INR','XYZ']},
  {prices:{'JPY.starter.monthly':1.5}}, {prices:{'USD.free.monthly':100}},
  {prices:{'INR.professional.yearly':-2}}, {prices:{'INR.professional.daily':20}},
  {prices:{'USD.enterprise.monthly':1.123}}, {billingCurrency:'USD'}
])('rejects invalid settings %j', patch=>{
  expect(pricingSchema.safeParse({...valid,...patch}).success).toBe(false);
});
