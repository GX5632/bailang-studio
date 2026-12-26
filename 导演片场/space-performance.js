import {sample,round,shotStart,readKeys} from './motion.js';
import {heading,distance,closest} from './space-traffic.js';
import {breadth} from './scale.js';
import {rowFor} from './space-intent.js';

const point=(o,time)=>({x:round(o.x),y:round(o.y),z:round(o.z),yaw:round(o.yaw),time});
const distinct=(u,v)=>Math.abs((u-v+540)%360-180)>4;
// Only used for new, AI-planned takes. Timings come from the retained screenplay cuts.
// The model supplies references, never world coordinates or unchecked keyframes.
export function perform(s,scene,cast,blocks,byId,notes,navigate){
 const shots=scene.p.drafts;
 if(!s.shell||!shots?.length||scene.retake||!scene.beats)return;
 const start=i=>shotStart({shots},i);
 const actors=cast.filter(a=>a.keys?.length);
 // A staggered group is already timed as a unit. Never move just one of its paths.
 if(actors.length===1){
  const a=actors[0],cue=scene.cues?.find(c=>c.entry&&c.actor===a.name);
  const i=cue?shots.findIndex(c=>c.refs?.includes(scene.p.lineIds[cue.line-1])):-1;
  if(i>0&&a.keys.at(-1).time<=shots[i].sec){
   a.keys=a.keys.map(k=>({...k,time:round(k.time+start(i))}));
   a.keys.unshift({...a.keys[0],time:0,action:'hold'})
  }
 }
 const {w,d,door}=s.shell;
 function focus(token,a,t){
  if(!token)return;
  if(token==='door')return {x:(door==='left'?-1:1)*(w/2-1),z:-d/2+.48};
  if(token==='window'&&s.shell.window)return {x:-w/2+.55,z:0};
  const matches=Object.values(s.items).filter(o=>!o.hide&&o!==a&&
   (o.name===token||rowFor(byId,o)?.id===token||rowFor(byId,o)?.aliases?.includes(token)));
  if(matches.length===1)return sample(matches[0],t)
 }
 const performed=new Set();
 for(const b of [...scene.beats].sort((a,b)=>a.shot-b.shot)){
  const i=b.shot-1,a=cast.find(a=>a.name===b.actor);
  if(!a||!shots[i])continue;
  const begin=start(i),end=start(i+1),keys=(a.keys||[]).map(k=>({...k}));
  const at=round(Math.max(begin+Math.min(.36,shots[i].sec*.1),keys.at(-1)?.time||0)),room=round(end-at-.06);
  const fail=why=>notes.push('第 '+b.shot+' 镜 · '+a.name+' · '+why);
  if(room<.35||end>720||keys.length>490){fail('与已有动作或镜头时长冲突');continue}
  const from=point(sample(a,at),at),target=focus(b.to,a,at);
  if(!target&&b.action!=='hand'){fail('走位或朝向目标未确定');continue}
  const yaw=target&&distance(from,target)>.1?heading(from,target):from.yaw;
  if(!keys.length&&at>0)keys.push({...from,time:0});
  if(keys.at(-1)?.time!==at){
   if(keys.length)keys.at(-1).action='hold';
   keys.push({...from})
  }
  const append=(action,dest)=>{keys.at(-1).action=action;keys.push(dest)};
  if(b.action==='walk'&&distance(from,target)>1.2){
   const rest=cast.filter(o=>o!==a).map(o=>[sample(o,at)]);
   let nav;
   try{nav=navigate(s.shell,blocks,rest,breadth(a)/2+.09,{x:from.x,z:from.z})}
   catch{fail('起步位置受阻');continue}
   const score=p=>distance(p,target)+.12*distance(p,from);
   const goal=nav.queue.reduce((u,v)=>score(u)<score(v)?u:v);
   if(distance(goal,target)>1.7||distance(goal,from)<.24){fail('没有可达的停步点');continue}
   const path=nav.path(goal);
   const span=path.slice(1).reduce((sum,p,j)=>sum+distance(p,path[j]),0);
   if(span>room*1.7||keys.length+path.length>512){fail('可走路径超过原镜头时长或关键帧容量');continue}
   const speed=Math.max(1.12,span/room);
   for(const [j,p] of path.entries())if(j){
    const time=round(keys.at(-1).time+distance(path[j-1],p)/speed);
    append('walk',{x:p.x,y:from.y,z:p.z,yaw:heading(p,path[j+1]||target),time})
   }
  }else{
   const hand=b.action==='hand';
   if(!hand&&!distinct(yaw,from.yaw))continue;
   const duration=Math.min(room,hand?2.1:1);
   if(room>duration+.1){
    append('hold',{...from,time:round(at+(room-duration)*.32)})
   }
   append(hand?'hand':'turn',{...from,yaw,time:round(keys.at(-1).time+duration)})
  }
  if(cast.some(o=>o!==a&&closest(keys,o.keys||[point(o,0)]).min<(breadth(o)+breadth(a))/2+.06)){
   fail('与其他演员的路径冲突');continue
  }
  a.keys=readKeys(keys);performed.add(b.shot)
 }
 if(performed.size)notes.push('已按原分镜写入 '+performed.size+' 镜的表演关键帧，手势仅示意动作')
}
