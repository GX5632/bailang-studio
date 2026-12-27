import {propEvidence,allowed} from './shot-intent.js';
import {tableForm} from './table-forms.js';

const table=t=>/(桌|台面|柜台|案几|茶几|吧台|操作台|台上|工作台|柜面|案上|案头)/.test(t);
const surface=t=>!/墙上|挂在|悬挂|贴在|地上|地面|掉落|手中|手里|怀里|口袋|包里/.test(t);
export function formRequest(p,name,shape){
 const evidence=propEvidence(p,name).find(({text,line})=>surface(text)&&
  (table(text)||table(p.lines[line-1].split(name)[0].split(/[。！？；]/).pop())));
 if(!evidence)return;
 const row=tableForm(shape);
 if(row)return {...evidence,word:name,row,q:1,zone:''}
}
// Library quantities belong to a model family. A prop in the script belongs to a role.
// Two named roles may need two editable copies of the same model.
export function roleNames(p,wants){
 const names=new Map();
 for(const n of p.props){
  if(!allowed(p,n)||!propEvidence(p,n).length)continue;
  const ranked=[];
  for(const [id,w] of wants){
   const r=w.row;
   if(r.category!=='prop'||r.role==='phone'||r.state||!r.placement.allowed.includes('table'))continue;
   const candidates=[w.word,r.name,...r.aliases||[]].filter(Boolean);
   const score=Math.max(...candidates.map(t=>n===t?100+t.length:t.length>1&&n.endsWith(t)?t.length:0));
   if(score)ranked.push({id,score})
  }
  ranked.sort((a,b)=>b.score-a.score);
  if(!ranked.length||ranked[0].score===ranked[1]?.score)continue;
  const id=ranked[0].id;
  if(!names.has(id))names.set(id,[]);
  names.get(id).push(n)
 }
 return names
}
export function looseForms(p,doubles){
 const result=new Map();
 for(const n of p.props){
  const shape=p.info?.assets?.find(a=>a.type==='props'&&a.name===n)?.tableShape;
  const need=shape&&formRequest(p,n,shape);
  if(need)result.set(n,need);
  else if(doubles?.has(n)&&propEvidence(p,n).length)result.set(n,{word:n,q:1,row:doubles.get(n)})
 }
 return result
}
export function surfaceNames(need,all){
 if(need.support)return need;
 const hosts=[...all.values()].filter(w=>w.row.anchors?.some(a=>a.type==='support'&&a.id==='top')&&
  need.text?.includes(w.word));
 return hosts.length===1?{...need,support:hosts[0].row.id}:need
}
