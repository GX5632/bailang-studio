import SAT from 'sat';
import {stamp,actor,revisionPending} from './space-record.js';
import {sample,shotStart} from './motion.js';
import {breadth} from './scale.js';
import {box,footprintBox} from './space-geometry.js';
import {primitives,rowFor,readDirections} from './space-intent.js';
import {direction} from './space-direct.js';
import {obstacle} from './space-coverage.js';
import {planReflow,acceptReflow} from './space-reflow.js';
import {reviewCut} from './space-framing.js';

const rad=Math.PI/180;
const eq=(a,b)=>stamp([a])===stamp([b]);
const objects=s=>Object.entries(s.items).filter(([,o])=>!o.hide&&!actor(o)&&o.kind!=='lamp');
const oldMark=(s,o)=>s.rehearsal?.items.find(([id])=>id===o.uid);
const generated=(s,o)=>oldMark(s,o)?.[1]===stamp(o);
function moveSupport(report,lookup){
 const {next,original,blocked,moved,changes}=report;
 for(const [id,host] of objects(original)){
  if(!moved.has(id))continue;
  const top=lookup(host)?.anchors?.find(a=>a.type==='support'&&a.id==='top'&&a.usableXZ);
  if(!top)continue;
  const [x,y,z]=top.position.map(v=>v*host.size),[w,d]=top.usableXZ.map(v=>v*host.size);
  const c=Math.cos(host.yaw*rad),s=Math.sin(host.yaw*rad);
  for(const [child,o] of objects(original)){
   if(child===id||Math.abs(o.y-host.y-y)>.035)continue;
   const a=(o.x-host.x)*c-(o.z-host.z)*s,b=(o.x-host.x)*s+(o.z-host.z)*c;
   if(Math.abs(a-x)>w/2+.01||Math.abs(b-z)>d/2+.01)continue;
   const h=next.items[id],target=next.items[child];
   if(!h||!target||!eq(h.asset,host.asset)||h.size!==host.size){
    blocked.push(host.name+' 承托着 '+o.name+'，请先核对台面');continue
   }
   if(h.x===host.x&&h.y===host.y&&h.z===host.z&&h.yaw===host.yaw)continue;
   if(!generated(original,o)||o.keys||o.states||o.moves||moved.has(child)){
    blocked.push(o.name+' 有独立修改，不能随 '+host.name+' 自动平移');continue
   }
   const cos=Math.cos(h.yaw*rad),sin=Math.sin(h.yaw*rad);
   Object.assign(target,{x:h.x+a*cos+b*sin,z:h.z+b*cos-a*sin,y:h.y+y,yaw:(o.yaw+h.yaw-host.yaw+540)%360-180});
   moved.add(child);changes.push(o.name+' · 随 '+host.name+' 移动')
  }
 }
}
function obstacles(s,lookup){
 return objects(s).flatMap(([id,o])=>{
  const row=lookup(o);
  if(!row)return [];
  const volume=obstacle(o,row);
  return [{id,...volume,poly:footprintBox(o,'old',-.03,row).poly}]
 })
}
function bounds(report,blocks){
 const {original,next,moved,blocked}=report;
 const shell=next.shell;
 if(!shell)return;
 const {w,d,door}=shell;
 const wall=original.shell.w!==w||original.shell.d!==d;
 const gate=door&&box((door==='left'?-1:1)*(w/2-1),-d/2+.55,1.03,1.1);
 for(const a of blocks){
  if(a.o.y>1.95)continue;
  if(gate&&(wall||door!==original.shell.door||moved.has(a.id))&&SAT.testPolygonPolygon(gate.poly,a.poly))
   blocked.push(a.o.name+' 占用新入口');
  if(!wall&&!moved.has(a.id))continue;
  if(a.poly.calcPoints.some(t=>Math.abs(t.x+a.o.x)>w/2+.02||Math.abs(t.y+a.o.z)>d/2+.02))blocked.push(a.o.name+' 超出房间');
  if(!moved.has(a.id))continue;
  for(const b of blocks){
   if(a===b||b.top<=a.o.y+.015||a.top<=b.o.y+.015)continue;
   const contact=new SAT.Response();
   if(SAT.testPolygonPolygon(a.poly,b.poly,contact)&&contact.overlap>.025)
    blocked.push(a.o.name+' 与 '+b.o.name+' 重叠')
  }
 }
}
// Check the whole original path, including actors we cannot replan. Only new
// obstructions gate adoption. Existing problems remain in the local review.
function obstruction(s,o,blocks,moved,resized){
 const end=shotStart(s,s.shots.length),radius=breadth(o)/2;
 const relevant=blocks.filter(b=>moved.has(b.id)&&b.o.y<1.9);
 if(!relevant.length&&!resized)return;
 const times=new Set([0,end,...(o.keys||[]).map(k=>k.time)]);
 if(o.keys||o.moves)for(let n=1;n<end*20;n++)times.add(n/20);
 for(const time of times){
  const at=sample(o,time);
  if(resized&&(Math.abs(at.x)>s.shell.w/2-radius||Math.abs(at.z)>s.shell.d/2-radius))return '房间边界';
  const hit=relevant.find(b=>b.gap(at)<radius-.005);
  if(hit)return hit.o.name
 }
}
function affectedActors(report,rows,blocks){
 const {next,original,moved,part}=report;
 const dirty=new Set(),room=next.shell,base=original.shell;
 const work=readDirections(part,rows),lookup=new Map(rows.map(r=>[r.id,r]));
 const visible=Object.values(original.items).filter(o=>!o.hide);
 const changedObjects=new Set([...moved].map(id=>original.items[id]).filter(Boolean));
 const bindings=new Map(part.bindings.filter(b=>b.type==='props').map(b=>[b.name,original.items[b.item]]));
 work.retake={bindings,notes:report.notes,added:new Map()};
 for(const [id,o] of Object.entries(original.items)){
  if(o.hide||!actor(o))continue;
  const command=direction(work,o,visible,lookup);
  const touched=t=>t==='door'?room.door!==base.door:t==='window'?room.window!==base.window:changedObjects.has(t);
  const hit=obstruction(next,o,blocks,moved,room.w!==base.w||room.d!==base.d);
  if(touched(command.from)||touched(command.target)||hit||room.w!==base.w||room.d!==base.d){
   dirty.add(o.uid);
   report.routes.push({id,label:o.name,reason:hit?'路线遇到 '+hit:'起点或目标改变',changed:false})
  }
 }
 return dirty
}
export function resolveLayout(project,report,rows,replan){
 const {original,part,notes,protected:locked,blocked,moved}=report;
 const all=[...rows,...primitives],byId=new Map(all.map(r=>[r.id,r])),lookup=o=>rowFor(byId,o);
 const s=report.next;
 for(const o of Object.values(s.items))for(const ref of [o.asset,...(o.states||[]).map(k=>k.asset)]){
  if(!ref)continue;
  const row=byId.get(ref.id);
  if(!row||!eq(row.ref,ref))throw Error(o.name+' · 缺少原版模型，保留本场')
 }
 moveSupport(report,lookup);
 const blocks=obstacles(s,lookup);
 bounds(report,blocks);
 if(blocked.length)return;
 for(const id of moved){
  const old=original.items[id],o=s.items[id];
  if(old&&o&&generated(original,old))oldMark(s,o)[1]=stamp(o)
 }
 // Changing the version tag alone cannot move actors, lenses or lights.
 if(!report.changes.length)return;
 if(!s.shell){
  notes.push('此模板未提供可计算的室内边界，保留全部轨道，请手动复核取景。');return
 }
 const dirty=affectedActors(report,all,blocks);
 const base=s.rehearsal;
 const auto=!!(base&&replan&&!revisionPending(part,s));
 if(!auto)notes.push(!replan?'按选择保留原调度和机位。':base?'剧本动作有修改，请另做局部重排。':'未记录自动调度来源，已保护原有动作和机位。');
 const candidate={...project,version:15,scenes:project.scenes.map(t=>t===original?s:t)};
 const plan=planReflow(candidate,part,rows,base?.useBody,auto?dirty:new Set());
 const chosen=new Set();
 for(const r of plan.items){
  if(!generated(original,r.old)&&actor(r.old))locked.push(r.label+' · 动作');
  if(auto&&dirty.has(r.uid)&&r.next&&!r.protected)chosen.add(r.uid)
 }
 for(const r of plan.reports){
  const camera=plan.shots[r.i];
  const prev=reviewCut(original,r.i,part,byId,plan.ratio,null,false);
  const related=!eq(r.issues,prev.issues)||!eq(r.error,prev.error);
  const protect=!base||camera.protected;
  if(protect)locked.push(camera.label);
  const changed=!!(auto&&related&&!protect&&camera.next);
  if(changed)chosen.add(camera.uid);
  report.cameras.push({i:r.i,label:camera.label,changed,protect,mode:r.mode,
   issue:r.error||[...new Set(r.issues.map(t=>t.type))].join('、'),time:r.issues[0]?.at,
   axis:changed&&r.sideChange})
 }
 if(chosen.size){
  // Review only the new geometry. A different script is never silently accepted.
  try{report.next=acceptReflow(candidate,plan,chosen)}
  catch(e){blocked.push(e.message);return}
 }
 for(const row of report.routes){
  const o=report.next.items[row.id];row.changed=chosen.has(o.uid);
  if(!row.changed)notes.push(row.label+' · 保留原轨道，请核对起止位置');
  if(original.items[row.id].keys?.length&&!o.keys?.length)blocked.push(row.label+' 的动作无法排入原时长')
 }
 for(const o of Object.values(report.next.items).filter(o=>actor(o)&&!o.hide)){
  const hit=obstruction(report.next,o,blocks,moved,original.shell.w!==s.shell.w||original.shell.d!==s.shell.d);
  if(hit)blocked.push(o.name+' 与 '+hit+' 冲突，保留原场并调整布景')
 }
 for(const n of plan.notes)if(!n.includes('没有新的动作变化'))notes.push(n)
}
