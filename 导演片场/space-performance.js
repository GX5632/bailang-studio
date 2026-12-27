import {sample,round,shotStart,readKeys,beforeEntrance} from './motion.js';
import {heading,distance,closest} from './space-traffic.js';
import {breadth} from './scale.js';
import {rowFor} from './space-intent.js';
import {namedItems,actLabels} from './shot-intent.js';

const point=(o,time)=>({x:round(o.x),y:round(o.y),z:round(o.z),yaw:round(o.yaw),time});
const distinct=(u,v)=>Math.abs((u-v+540)%360-180)>4;
// Timing belongs to the actual performance, even when editorial order differs.
export function perform(s,scene,cast,blocks,byId,notes,navigate,operator){
 const shots=scene.retake?.shots||scene.p.drafts,acts=[];
 if(!s.shell||!shots?.length||!scene.beats?.length)return acts;
 const start=i=>shotStart({shots},i);
 const {w,d,door}=s.shell;
 function focus(token,a,t){
  if(!token)return;
  if(token==='door')return {x:(door==='left'?-1:1)*(w/2-1),z:-d/2+.48};
  if(token==='window'&&s.shell.window)return {x:-w/2+.55,z:0};
  const bound=scene.retake?.bindings.get(token);
  const matches=bound?[bound]:namedItems(Object.values(s.items).filter(o=>!o.hide&&o!==a&&!beforeEntrance(o,t)),token,scene.p,o=>rowFor(byId,o));
  if(matches.length===1)return {...sample(matches[0],t),item:matches[0]}
 }
 const performed=new Set();
 for(const b of scene.beats){
  const i=b.shot-1,a=cast.find(a=>a.name===b.actor);
  if(!a||!shots[i]||scene.retake?.held.has(a.uid))continue;
  const fail=why=>notes.push('第 '+b.shot+' 镜 · '+a.name+' · '+why);
  if(a===operator){fail('保留已排的物件推拉，请核对其余动作');continue}
  const shot=shots[i],peers=scene.beats.filter(e=>e.actor===b.actor&&e.shot===b.shot);
  const base=start(i)+(shot.inSec||0),span=((shot.outSec??shot.sec)-(shot.inSec||0))/peers.length;
  const begin=base+span*peers.indexOf(b),end=begin+span,keys=(a.keys||[]).map(k=>({...k}));
  const at=round(Math.max(begin+Math.min(.22,span*.06),keys.at(-1)?.time||0)),room=round(end-at-.06);
  if(room<.35||end>720||keys.length>490){fail('与已有动作或镜头时长冲突');continue}
  const from=point(sample(a,at),at),target=focus(b.to,a,at);
  if(!target&&b.to){fail('目标「'+b.to+'」缺失或不唯一，未排动作');continue}
  const reach=b.action==='hand'&&target?.item&&scene.p.props.includes(b.to);
  if(reach&&(distance(from,target)>1.04||target.y>1.85)){
   fail('距「'+b.to+'」过远，需先安排走位');continue
  }
  const yaw=target&&distance(from,target)>.1?heading(from,target):from.yaw;
  if(!keys.length&&at>0)keys.push({...from,time:0});
  if(keys.at(-1)?.time!==at){
   if(keys.length)keys.at(-1).action='hold';
   keys.push({...from})
  }
  const append=(action,dest)=>{keys.at(-1).action=action;keys.push(dest)};
  const timing=b.phase==='early'?.05:b.phase==='late'?.77:.32;
  const act=()=>({shot:b.shot,name:a.name,label:actLabels[b.action]+(b.to?' · '+({window:'窗口',door:'门口'}[b.to]||b.to):''),text:scene.p.lines[scene.p.lineIds.indexOf(b.ref)]});
  let moment;
  if(b.action==='walk'&&distance(from,target)>.88){
   const rest=cast.filter(o=>o!==a).map(o=>[sample(o,at)]);
   let nav;
   try{nav=navigate(s.shell,blocks,rest,breadth(a)/2+.09,{x:from.x,z:from.z})}
   catch{fail('起步位置受阻');continue}
   const score=p=>Math.abs(distance(p,target)-.67)+.12*distance(p,from);
   const goal=nav.queue.reduce((u,v)=>score(u)<score(v)?u:v);
   if(distance(goal,target)>1.7||distance(goal,from)<.24){fail('没有可达的停步点');continue}
   const path=nav.path(goal);
   const span=path.slice(1).reduce((sum,p,j)=>sum+distance(p,path[j]),0);
   if(span>room*1.7||keys.length+path.length>512){fail('可走路径超过原镜头时长或关键帧容量');continue}
   const speed=Math.max(1.12,span/room);
   const wait=round((room-span/speed)*timing);
   if(wait>.04)append('hold',{...from,time:round(at+wait)});
   moment=round(keys.at(-1).time+span/speed*.5);
   for(const [j,p] of path.entries())if(j){
    const time=round(keys.at(-1).time+distance(path[j-1],p)/speed);
    append('walk',{x:p.x,y:from.y,z:p.z,yaw:heading(p,path[j+1]||target),time})
   }
  }else{
   const hand=b.action==='hand';
   if(!hand&&!distinct(yaw,from.yaw))continue;
   const turn=hand&&reach&&distinct(yaw,from.yaw)?Math.min(.46,room*.29):0;
   const duration=Math.min(room-turn,hand?1.5:.85);
   if(room>duration+.1){
    const t=round(at+(room-duration-turn)*timing);
    if(t>at)append('hold',{...from,time:t})
   }
   if(turn)append('turn',{...from,yaw,time:round(keys.at(-1).time+turn)});
   // A free, editable spatial cue. It never parents an object to an actor.
   if(reach){
    const row=rowFor(byId,target.item),top=target.y+(row?.size[1]||0)*target.item.size;
    if(row?.placement.allowed.includes('table')&&target.y>.35&&top<1.45){
     keys.at(-1).touch={x:round(target.x),y:round(top),z:round(target.z)}
    }
   }
   moment=round(keys.at(-1).time+duration*.5);
   append(hand?'hand':'turn',{...from,yaw,time:round(keys.at(-1).time+duration)})
  }
  if(cast.some(o=>o!==a&&closest(keys,o.keys?.length?o.keys:[point(o,0)]).min<(breadth(o)+breadth(a))/2+.06)){
   fail('与其他演员的路径冲突');continue
  }
  if(scene.retake?.added.has(target?.item?.uid)){
   const anchors=scene.retake.anchors;
   anchors.set(a.uid,[...new Set([...(anchors.get(a.uid)||[]),target.item.uid])])
  }
  a.keys=readKeys(keys);performed.add(b.shot);
  acts.push({...act(),time:moment,to:b.to,action:b.action,ref:b.ref})
 }
 if(performed.size)notes.push('已按原分镜写入 '+performed.size+' 镜的表演关键帧，手势仅示意动作')
 return acts
}
