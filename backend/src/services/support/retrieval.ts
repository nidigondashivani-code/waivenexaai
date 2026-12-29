import type { Container } from '#app/container/index.js';
import { examples } from './examples.js';
import { productGuides, type Guide } from './product-guides.js';
import type { Language } from './dialogue.js';
import { normalize } from './dialogue.js';

// Local signed feature hashing. Word and subword features tolerate spelling differences.
// The same fixed vector space is used for pgvector and the read-only bundled examples.
export function embed(text:string) {
  const v = new Float64Array(384);
  function add(term:string, weight:number) {
    let hash = 2166136261;
    for(let i=0;i<term.length;i++) hash=Math.imul(hash ^ term.charCodeAt(i),16777619);
    const index=(hash>>>0)%v.length;
    v[index]=v[index]!+(hash<0?-weight:weight);
  }
  const tokens=normalize(text).split(/\s+/).filter(t=>! /^(how|what|my|to|is|do|i|a|can|the|are|me|you|your|it|an|for|please|ai)$/.test(t));
  for(const token of tokens){
    add(token,2);
    for(let i=0;i+3<=token.length;i++)add(token.slice(i,i+3),0.65);
  }
  const norm=Math.hypot(...v)||1;
  return Array.from(v,n=>n/norm);
}
// Cache only reviewed public guide content. No user input or model output enters this index.
// Prefer the detailed guide when an older example has the same normalized wording.
const guides: Guide[] = [...productGuides, ...examples];
const index=guides.filter(e=>!['blocked','unknown','hello'].includes(e.topic))
  .map(entry=>({entry,vectors:entry.questions.map(embed)}));
export function nearest(query:number[],admin:boolean){
  return index.filter(({entry})=>admin||entry.topic!=='platform').map(({entry,vectors})=>({
    ...entry, score:Math.max(...vectors.map(vector=>vector.reduce((s,x,i)=>s+x*query[i]!,0)))
  })).sort((a,b)=>b.score-a.score)[0];
}
type Article={question:string;answer:string;score:number};
export function localizedAnswer(match: ReturnType<typeof nearest>, language: Language) {
  if (!match || match.score < 0.85) return;
  return match.translations?.[language];
}

export async function approved(app:Container,query:number[]){
  if(!query.some(Boolean))return;
  const vector=JSON.stringify(query);
  const [hit]=await app.prisma.$queryRaw<Article[]>
    `SELECT question,answer,1-(embedding <=> ${vector}::vector) AS score
     FROM support_articles WHERE reviewer IS NOT NULL
     ORDER BY embedding <=> ${vector}::vector LIMIT 1`;
  return hit && hit.score>=0.7 ? hit : undefined;
}
