// Cut order belongs to the edit. All transforms and discrete changes below
// use performance time, including when the editor moves a shot to the front.
import {orderOf,cutStart,takeLength} from './cuts.js';
import {cameraAt} from './camera-motion.js';
import {sample,shotStart,round} from './motion.js';
import {stateAt} from './prop-state.js';
import {pointAt} from './project.js';
import {actor} from './space-record.js';
import {rowFor} from './space-intent.js';
import {obstacle,gate,blockerAt,objectFrame} from './space-coverage.js';
import {breadth,stature} from './scale.js';
import {hall} from './landmarks.js';

const rad=Math.PI/180;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const wrap=x=>(x+540)%360-180;
const visible=o=>!o.hide&&o.kind!=='lamp';
const lensFields=['x','y','z','yaw','tilt','mm'];
const lens=c=>Object.fromEntries(lensFields.map(k=>[k,round(c[k])]));
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const aliases=(o,rows)=>{
 const r=rowFor(rows,o);
 return [o.name,r?.name,...r?.aliases||[]]
};
export function cutWindow(s,i){
 const c=s.shots[i],base=shotStart(s,i),from=round(base+(c.inSec||0));
 return {i,base,from,stop:round(from+takeLength(c)-.01),start:cutStart(s,i)}
}
function subjects(s,c,p,rows){
 const items=Object.entries(s.items).filter(([,o])=>visible(o));
 const cast=items.filter(([,o])=>actor(o)).map(([id])=>id);
 const names=c.target?.trim();
 if(cast.length&&(names==='空间'||names&&names===p.place))return {ids:cast,wide:true};
 if(!names){
  if(c.follow)return cast.includes(c.follow)?{ids:[c.follow]}:{error:'跟拍主体缺失'};
  if(/全景|远景|群像|双人/.test(c.framing||c.name))return cast.length?{ids:cast,wide:true}:{error:'全景未指定主体'};
  return {error:'未指定取景主体'}
 }
 const ids=[];
 for(const n of names.split(/[、,，]/).map(t=>t.trim()).filter(Boolean)){
  const bound=p.bindings.filter(b=>b.name===n);
  let match=bound.length?bound.map(b=>b.item).filter(id=>s.items[id]&&visible(s.items[id])):items.filter(([,o])=>o.name===n).map(([id])=>id);
  if(!match.length&&!bound.length)match=items.filter(([,o])=>aliases(o,rows).includes(n)).map(([id])=>id);
  if(match.length!==1)return {error:n+(match.length?' · 主体不唯一':' · 主体缺失或隐藏')};
  ids.push(match[0])
 }
 if(!ids.length)return {error:'未指定取景主体'};
 // A manipulation shot needs both the operator and the moving object.
 if(c.framing==='中景'&&ids.some(id=>s.items[id].keys?.some(k=>k.action==='glide'))){
  const operators=cast.filter(id=>s.items[id].keys?.some(k=>k.action==='pull'));
  if(operators.length===1)ids.push(operators[0])
 }
 return {ids:[...new Set(ids)],wide:/全景|远景/.test(c.framing)}
}
function timesFor(s,w,proposal){
 const {base,from,stop,i}=w,marks=new Set([from,stop,round((from+stop)/2)]);
 const add=t=>{if(t>=from&&t<=stop)marks.add(round(t))};
 let moving=false;
 function keys(track,offset=0){
  if(!track?.length)return;
  moving=true;
  for(const [j,k] of track.entries()){
   const t=round(offset+k.time);
   add(t);add(round(t-.01));
   const prev=track[j-1];
   if(prev&&t>=from&&offset+prev.time<=stop){
    const span=k.time-prev.time;
    // Short darts across a sightline can fall between regular samples.
    const n=Math.min(Math.ceil(span*100),Math.max(2,Math.ceil(distance(k,prev)/.22)));
    for(let b=1;b<n;b++)add(t-b*span/n)
   }
  }
 }
 keys(s.shots[i].frames,base);
 keys(proposal?.frames,base);
 for(const o of Object.values(s.items).filter(visible)){
  keys(o.keys);
  for(const m of o.moves||[]){moving=true;add(m.start);add(m.start+m.duration)}
  for(const e of o.states||[]){add(e.time);add(e.time-.01)}
 }
 if(moving)for(let t=from;t<stop;t=round(t+.08))add(t);
 return [...marks].sort((a,b)=>a-b)
}
function makeTick(s,time,rows,ids){
 const people=[],blocks=[],byKey=new Map();
 for(const [id,o] of Object.entries(s.items)){
  if(!visible(o))continue;
  const pose=sample(o,time),state=stateAt(o,time),a={...state,...pose,id};
  if(actor(a)){
   const height=stature(a)-(.37*a.size+.45*(a.size-1))*(pose.seated||0);
   const person={...pose,a,height};people.push(person);byKey.set(id,person)
  }else{
   const size=rowFor(rows,a)?.size||hall.furniture[a.kind];
   if(!size)continue;
   const b=obstacle(a,{size});
   blocks.push(b);byKey.set(id,{...pose,a,b,height:b.top-a.y})
  }
 }
 return {time,people,blocks,targets:ids.map(id=>byKey.get(id))}
}
function aim(tick,wide,c){
 const targets=tick.targets;
 const p={x:0,y:0,z:0};
 for(const q of targets){
  const level=(q.b||wide) ? .5 : c.framing==='特写' ? .87 : c.framing==='中景' ? .68 : .8;
  p.x+=q.x;p.z+=q.z;p.y+=q.y+q.height*level
 }
 for(const k of ['x','y','z'])p[k]/=targets.length;
 return p
}
function humanFrame(cam,q,tick,ratio,wide,c){
 const {a,height:h}=q,turn=cam.yaw*rad;
 const point=(v,u=0)=>({x:q.x+u*Math.cos(turn)*breadth(a),y:q.y+v*h,z:q.z-u*Math.sin(turn)*breadth(a)});
 const head=point(.89),body=c.framing==='特写' ? .8 : c.framing==='中景' ? .54 : .71;
 const half=c.framing==='特写' ? .22 : .4;
 const samples=[point(body,-half),point(body,half),point(.96,-.2),point(.96,.2)];
 if(wide)samples.push(point(.02),point(.46));
 const extent=Math.max(...[point(1.01),...samples].map(p=>gate(cam,p,ratio)));
 const blocked=p=>blockerAt(cam,p,a,tick.people,tick.blocks);
 let blocker=blocked(head);
 if(!blocker){
  const hits=samples.map(blocked).filter(Boolean);
  if(hits.length>=2)blocker=hits[0]
 }
 return {extent,blocker}
}
// Test the subject, not the entire actor silhouette for a close-up.
// For props retain the same 27 oriented samples as initial shot planning.
function measure(cam,tick,ctx){
 const {ratio,wide,c}=ctx;
 let extent=0;
 const issues=[];
 for(const q of tick.targets){
  let r;
  if(q.b){
   let obstacle;
   const v=objectFrame(cam,q.b,q,tick.people,tick.blocks,ratio,o=>obstacle??=o);
   r={extent:v.extent,blocker:v.blocked>.25&&obstacle}
  }else r=humanFrame(cam,q,tick,ratio,wide,c);
  extent=Math.max(extent,r.extent);
  const fault=(type,by,weight)=>issues.push({type,id:q.a.id,name:q.a.name,by:by?.id,blocker:by?.name,weight});
  if(ctx.s.shell&&!safePosition(ctx.s,cam,tick))fault('机位受阻',null,3);
  if(r.extent>1)fault('出画',null,Math.min(r.extent,5));
  if(r.blocker)fault('遮挡',r.blocker,2)
 }
 return {extent,issues}
}
function cameraPath(ctx,c){
 const s={...ctx.s,shots:ctx.s.shots.slice()};
 s.shots[ctx.i]=c;
 return time=>cameraAt(s,time,ctx.i,true)
}
function inspect(ctx,c){
 const at=cameraPath(ctx,c),ranges=[];
 let last=new Map();
 for(const tick of ctx.ticks){
  const now=new Map(),t=tick.time;
  for(const fault of measure(at(t),tick,ctx).issues){
   const key=[fault.id,fault.type,fault.by].join('/');
   let r=last.get(key);
   if(!r){r={...fault,from:t,at:t};ranges.push(r)}
   if(fault.weight>r.weight){r.weight=fault.weight;r.at=t}
   r.to=t;now.set(key,r)
  }
  last=now
 }
 for(const r of ranges)if(r.type==='遮挡'){
  const mid=(r.from+r.to)/2;
  r.at=ticksNear(ctx.ticks,mid)
 }
 return ranges
}
const ticksNear=(ticks,t)=>ticks.reduce((best,v)=>Math.abs(v.time-t)<Math.abs(best-t)?v.time:best,ticks[0].time);
function context(s,i,p,rows,ratio,proposal){
 const c=s.shots[i],w=cutWindow(s,i),focus=subjects(s,c,p,rows);
 if(focus.error)return {...w,error:focus.error};
 const ticks=timesFor(s,w,proposal).map(t=>makeTick(s,t,rows,focus.ids));
 if(ticks.some(t=>t.targets.some(q=>!q)))return {...w,error:'缺少主体模型尺寸'};
 const wide=!!focus.wide;
 for(const tick of ticks)tick.aim=aim(tick,wide,c);
 return {...w,s,c,wide,ratio,ids:focus.ids,ticks}
}

function safePosition(s,cam,tick){
 const room=s.shell||hall;
 if(cam.y<.25||cam.y>room.h-.06||cam.x<-room.w/2+.1||cam.z<-room.d/2+.1)return false;
 if(!s.shell&&Math.abs(cam.x)>hall.walkWidth/2-.1)return false;
 if(tick.people.some(p=>distance(p,cam)<breadth(p.a)/2+.11&&cam.y<p.y+p.height+.1))return false;
 return !tick.blocks.some(b=>cam.y>b.o.y&&cam.y<b.top+.1&&b.gap(cam)<.13)
}
function aimFrom(position,focus){
 const cam={...position,mm:18};
 pointAt(cam,focus.x,focus.y,focus.z);
 return lens(cam)
}
// Search the original camera side first. A static alternative and a pan
// use the same screen-space metric. Motion is saved as ordinary camera keys.
function replacement(ctx){
 const {s,c,ticks,wide,base}=ctx;
 const mid=ticks[Math.floor(ticks.length/2)],first=ticks[0];
 const current=cameraAt(s,mid.time,ctx.i,true);
 const subject=mid.targets[0],focus=mid.aim;
 const radius=distance(current,focus);
 const front=Math.atan2(current.x-focus.x,current.z-focus.z)/rad;
 const size=subject.b?Math.max(subject.b.span,subject.height):0;
 const R=wide?Math.max(3.5,...mid.targets.map(q=>distance(q,focus)*2.1+1.8)):
  subject.b?Math.max(.55,size*2.1):c.framing==='特写'?1.45:2.35;
 const moving=ticks.some(t=>distance(t.aim,focus)>.12||Math.abs(t.aim.y-focus.y)>.1);
 const candidates=[],seen=new Set();
 const sample=ticks.length<=12?ticks:Array.from({length:12},(_,i)=>ticks[Math.round(i*(ticks.length-1)/11)]);
 const partner=mid.people.find(q=>q!==subject);
 const side=cam=>partner&&(partner.x-subject.x)*(cam.z-subject.z)-(partner.z-subject.z)*(cam.x-subject.x);
 function offer(pos,pan,penalty){
  const key=[pos.x,pos.y,pos.z,pan].join('/');
  if(seen.has(key))return;
  seen.add(key);
  let extent=0;
  for(const tick of sample){
   const cam=aimFrom(pos,pan?tick.aim:focus);
   if(Math.abs(cam.tilt)>88||!safePosition(s,cam,tick))return;
   const m=measure(cam,tick,ctx);
   if(m.issues.length||m.extent>.98)return;
   extent=Math.max(extent,m.extent)
  }
  const limit=Math.floor(18*.9/Math.max(extent,.001));
  const mm=clamp(Math.min(limit,Math.max(c.mm,wide?28:50)),18,105);
  const off=extent*mm/18;
  const sideChange=side(pos)*side(current)<-.01;
  const rear=subject.b||wide?0:Math.max(0,Math.abs(wrap(Math.atan2(pos.x-subject.x,pos.z-subject.z)/rad-subject.yaw))-65);
  const cost=penalty+(pan?1.8:0)+Math.abs(mm-current.mm)*.055+Math.abs(off-.83)*6+
   (sideChange?6:0)+rear*.09+Math.abs(pos.y-current.y)*.6;
  candidates.push({pos,pan,mm,cost,sideChange})
 }
 const test=(pos,cost)=>{
  offer(pos,false,cost);
  if(moving)offer(pos,true,cost)
 };
 test({x:current.x,y:current.y,z:current.z},0);
 for(const delta of [0,18,-18,35,-35,55,-55,80,-80,110,-110,145,-145,180]){
  const angle=(front+delta)*rad;
  for(const r of new Set([R,R*1.4,Math.max(.55,radius)])){
   const y=wide?1.82:subject.b?Math.min(2,focus.y+Math.min(.85,r)):focus.y+.08;
   for(const height of [y,Math.min(y+.58,(s.shell||hall).h-.18)]){
    test({x:round(focus.x+Math.sin(angle)*r),y:round(height),z:round(focus.z+Math.cos(angle)*r)},
     1+Math.abs(delta)*.031+Math.abs(r-R)*.45)
   }
  }
 }
 // Reject rather than average away a single bad interval. Resample through
 // the editor interpolator, including wrap-around, before exposing a change.
 for(const option of candidates.sort((a,b)=>a.cost-b.cost)){
  const {pos,mm,pan,sideChange}=option;
  const shot={...c,...aimFrom(pos,pan?first.aim:focus),mm};
  delete shot.frames;delete shot.follow;
  if(pan){
   const knots=[first];
   for(const t of ticks.slice(1))if(t===ticks.at(-1)||t.time-knots.at(-1).time>=.18)knots.push(t);
   shot.frames=knots.map(t=>({...aimFrom(pos,t.aim),mm,time:round(t.time-base),ease:'linear'}));
   if(shot.frames.some(k=>Math.abs(k.tilt)>89))continue
  }
  const at=cameraPath(ctx,shot);
  if(ticks.some(t=>!safePosition(s,at(t.time),t)||measure(at(t.time),t,ctx).issues.length))continue;
  return {shot,mode:pan?'自动摇摄':distance(current,pos)<.01?'原位调整':'替代角度',sideChange}
 }
}
export function reviewCut(s,i,p,rows,ratio,proposal,allowSolve=true){
 const ctx=context(s,i,p,rows,ratio,proposal);
 const report={...cutWindow(s,i),issues:[],ids:ctx.ids||[],error:ctx.error};
 if(ctx.error)return report;
 report.issues=inspect(ctx,ctx.c);
 report.samples=ctx.ticks.length;
 if(!allowSolve)return report;
 if(proposal&&!inspect(ctx,proposal).length){
  report.shot=proposal;report.mode='随调度调整'
 }else if(report.issues.length){
  const fix=replacement(ctx);
  if(fix)Object.assign(report,fix)
 }
 return report
}
export function reviewOrder(s,reports){
 return orderOf(s).map(i=>reports[i]).filter(Boolean)
}
