import {cutWindow,reviewCut} from './space-framing.js';
import {actLabels,namedItems} from './shot-intent.js';
import {rowFor} from './space-intent.js';
import {sample,beforeEntrance} from './motion.js';
import {distance,heading} from './space-traffic.js';
import {cameraAt} from './camera-motion.js';

const actor=o=>o.kind==='a'||o.kind==='b';
const angle=(a,b)=>Math.abs((a-b+540)%360-180);
const inFrame=o=>!o.hide&&o.kind!=='lamp';
// Diagnose the saved tracks, including edits and trims, never a cached promise from the planner.
export function shotEvidence(s,i,p,rows,report){
 const c=s.shots[i],w=cutWindow(s,i),warnings=[],proxies=[],events=[];
 const objects=Object.values(s.items).filter(inFrame);
 const resolve=n=>{
  const links=p.bindings?.filter(b=>b.name===n);
  const matches=links?.length?links.map(b=>s.items[b.item]).filter(o=>o&&inFrame(o)):
   namedItems(objects,n,p,o=>rowFor(rows,o));
  return matches.length===1?matches[0]:null
 };
 const mark=o=>{
  if(!o?.standin&&!rowFor(rows,o)?.proxy)return;
  proxies.push(o.name+' · 白模替身 '+(rowFor(rows,o)?.name||'待核对'))
 };
 for(const id of report.ids)mark(s.items[id]);
 if(report.error)warnings.push(report.error);
 for(const issue of report.issues)warnings.push(issue.name+' · '+issue.type+(issue.blocker?'（'+issue.blocker+'）':''));
 for(const b of c.plays||[]){
  const a=resolve(b.actor),label=b.actor+' '+actLabels[b.action]+' '+(b.to==='door'?'入口':b.to==='window'?'窗口':b.to);
  if(p.lineIds&&!p.lineIds.includes(b.ref)){warnings.push(label+' · 原文已变');continue}
  if(!a||!actor(a)){warnings.push(label+' · 演员未就位');continue}
  const fixed=b.to==='door'||b.to==='window';
  const to=b.to&&!fixed?resolve(b.to):null;
  if(b.to&&!fixed&&!to){warnings.push(label+' · 动作目标缺失或不唯一');continue}
  if(to)mark(to);
  const target=t=>to?sample(to,t):s.shell&&fixed?b.to==='door'?{x:(s.shell.door==='left'?-1:1)*(s.shell.w/2-1),z:-s.shell.d/2+.48}:{x:-s.shell.w/2+.55,z:0}:null;
  const keys=a.keys||[];
  const ranges=keys.flatMap((k,j)=>{
   if(!keys[j+1]||keys[j+1].time<=w.from||k.time>=w.stop)return [];
   if(k.action!==b.action&&!(k.action==='run'&&b.action==='walk'))return [];
   return [[Math.max(w.from,k.time),Math.min(w.stop,keys[j+1].time)]]
  });
  const facing=t=>{
   const goal=target(t),pose=sample(a,t);
   return goal&&(distance(pose,goal)<.1||angle(pose.yaw,heading(pose,goal))<32)
  };
  if(!ranges.length&&b.action==='turn'&&facing(w.stop)){events.push(label+' · 已朝向');continue}
  if(!ranges.length){warnings.push(label+' · 镜内无对应动作');continue}
  const last=ranges.at(-1)[1],time=b.action==='hand'?(ranges[0][0]+ranges[0][1])/2:last;
  const goal=target(time),pos=sample(a,time);
  if(goal&&b.action==='turn'&&!facing(time))warnings.push(label+' · 朝向偏离');
  else if(goal&&b.action==='walk'&&distance(pos,goal)>1.7)warnings.push(label+' · 未到达');
  else if(to&&!actor(to)&&b.action==='hand'&&pos.touch&&distance(pos.touch,goal)>.12)warnings.push(label+' · 道具与手势落点错开');
  else if(to&&!actor(to)&&b.action==='hand'&&distance(pos,goal)>(pos.touch ? .8 : 1.04))warnings.push(label+' · 超出手势范围');
  else events.push(label+' · '+time.toFixed(2)+' s')
 }
 return {warnings:[...new Set(warnings)],proxies:[...new Set(proxies)],events}
}
// A two-person axis is a soft preference. Opening or crossing a line is still a director's choice.
function axis(s,c,t){
 const pair=Object.values(s.items).filter(o=>actor(o)&&inFrame(o)&&!beforeEntrance(o,t));
 if(pair.length!==2||!pair.some(o=>o.name===c.target))return;
 const [a,b]=pair.map(o=>sample(o,t));
 const side=pos=>(b.x-a.x)*(pos.z-a.z)-(b.z-a.z)*(pos.x-a.x);
 return {side,sign:Math.sign(side(c)),gap:Math.abs(side(c))/Math.max(distance(a,b),.01)}
}
export function reviewTake(take,p,rows,ratio){
 const {s,notes}=take;
 if(!p.drafts?.length||!s.shell&&s.template!=='hall')return;
 let last;
 take.review=s.shots.map((c,i)=>{
  const draft=p.drafts[i],manual=!!(draft.frames||draft.follow||Number.isFinite(draft.x));
  const w=cutWindow(s,i),mid=(w.from+w.stop)/2;
  const side=axis(s,c,mid);
  const retain=side&&last&&side.sign!==last&&side.gap>.2&&!c.frames?.length&&!c.follow&&!/越轴|跨轴|绕拍|环绕/.test(c.intention||'');
  const preferred=retain?pos=>Math.sign(side.side(pos))===last:undefined;
  const check=reviewCut(s,i,p,rows,ratio,null,!manual,preferred);
  if(check.shot){
   s.shots[i]=check.shot;
   notes.push('第 '+(i+1)+' 镜 · '+check.mode)
  }
  const report=check.shot?reviewCut(s,i,p,rows,ratio,null,false):check;
  const result=shotEvidence(s,i,p,rows,report);
  const cam=cameraAt(s,mid,i,true),current=axis(s,{...c,...cam},mid);
  if(current&&current.gap>.2){
   if(retain&&current.sign!==last)result.warnings.push('跨轴 · 请复核视线');
   last=current.sign
  }
  if(result.warnings.length)notes.push('第 '+(i+1)+' 镜 · '+result.warnings.join('、'));
  return result
 })
}
