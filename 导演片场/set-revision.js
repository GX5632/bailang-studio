import {fixedSet} from './continuity.js';
import {decode,validName} from './project.js';
import {uuid} from './cuts.js';
import {actor,stamp} from './space-record.js';
import {outputIssues} from './output-source.js';
import {resolveLayout} from './set-routes.js';

const clone=structuredClone;
const same=(a,b)=>stamp([a])===stamp([b]);
const key=o=>o.origin||o.uid;
const props=['kind','asset','name','x','y','z','yaw','size','look','clearTop'];
const labels={w:'面宽',d:'进深',h:'层高',door:'入口',window:'开窗',furnishingScale:'布景比例',kit:'陈设组合',aisle:'通道'};
const still=o=>!o.hide&&!actor(o)&&o.kind!=='lamp'&&!o.keys&&!o.moves&&!o.states&&!o.flipped;
const built=o=>!o.asset?!o.kind.startsWith('form_')&&!['bag','phone','letter','blueEnvelope','cup','report','box','car'].includes(o.kind):o.y<.05;
const findSet=(p,id)=>p.sets?.find(t=>t.uid===id);
const content=s=>stamp({...s,at:0,sel:'cam',name:'',folder:''});
export const reviewStamp=p=>stamp({...p,active:0,scenes:p.scenes.map(s=>({...s,at:0,sel:'cam',folder:''}))});

export function draftVersion(p,s){
 const parent=findSet(p,s.setVersion),sets=p.sets?.filter(t=>t.site===s.site)||[];
 const ids=Object.entries(s.items).filter(([,o])=>still(o)&&(built(o)||Object.values(parent?.items||{}).some(v=>v.origin===key(o)))).map(([id])=>id);
 const name=p.registry.find(t=>t.uid===s.site).name.slice(0,15);
 let n=sets.length+1;
 const title=()=>{while(sets.some(t=>t.title===name+' · V'+n))n++;return name+' · V'+n++};
 const current=fixedSet(s,title(),ids);
 if(parent?.site===s.site)return {version:current,add:[current]};
 delete current.parent;
 // An unversioned source needs a frozen common ancestor for later merges.
 const version={...clone(current),parent:current.uid,uid:uuid(),title:title()};
 return {version,add:[current,version]}
}
export function existingVersion(p,id){
 const version=findSet(p,id);
 if(!version)throw Error('布景版本不存在');
 return {version,add:[]}
}
function ancestor(sets,s,version){
 const chain=id=>{
  const list=[];
  while(id){
   const entry=sets.find(t=>t.uid===id);
   if(!entry||list.includes(entry)||entry.site!==s.site)break;
   list.push(entry);id=entry.parent
  }
  return list
 };
 const remote=chain(version.uid);
 if(!s.setVersion)return remote.at(-1);
 const local=chain(s.setVersion);
 if(local.includes(version))return local[0];
 return local.find(t=>remote.includes(t))
}
function byOrigin(items){
 const map=new Map();
 for(const [id,o] of Object.entries(items)){
  if(actor(o)||o.kind==='lamp')continue;
  if(map.has(key(o)))throw Error('存在重复物件来源，请手动核对 '+o.name);
  map.set(key(o),{id,o})
 }
 return map
}
function change(dest,field,value){
 if(value===undefined)delete dest[field];else dest[field]=clone(value)
}
function mergeLayout(p,s,draft,part){
 const {version:v,add}=draft,sets=[...p.sets||[],...add];
 if(!p.story.parts.includes(part)||!part.link||s.site!==part.site||s.site!==v.site||s.template!==v.template||!!s.shell!==!!v.shell)
  throw Error('地点或空间骨架不同，保留原片场');
 if(s.setVersion===v.uid)throw Error('本场已采用此版，保留本场调整');
 const base=ancestor(sets,s,v);
 if(!base)throw Error('没有共同布景来源，保留独立片场');
 const next=clone(s),changes=[],blocked=[],moved=new Set();
 const before=byOrigin(base.items),remote=byOrigin(v.items),local=byOrigin(next.items);
 // Independent versions may share a name but not a single physical object.
 if(!s.setVersion&&base.source!==s.uid&&before.size&&![...before.keys()].some(id=>local.has(id)))
  throw Error('没有相同的陈设来源，不能按名称覆盖本场');
 function patch(dest,orig,incoming,k,label){
  if(same(dest[k],incoming[k]))return false;
  if(same(orig[k],incoming[k])&&base!==v)return false;
  if(!same(dest[k],orig[k])){
   blocked.push(label+' · 本场与新版均有修改');return false
  }
  change(dest,k,incoming[k]);return true
 }
 for(const k of ['kit','aisle'])if(patch(next,base,v,k,labels[k]))changes.push(labels[k]);
 if(next.shell)for(const k of ['w','d','h','door','window','furnishingScale']){
  if(patch(next.shell,base.shell,v.shell,k,labels[k]))changes.push(labels[k]+' · '+show(s.shell[k])+' → '+show(v.shell[k]))
 }
 for(const [origin,{o:anchor}] of before){
  const item=local.get(origin),now=remote.get(origin)?.o;
  // The first freeze can happen after the source stage has been redressed.
  // A sibling's untouched generated transform is evidence of the earlier
  // placement. Never infer it from coordinates, a label or a different UID.
  const untouched=!s.setVersion&&item&&still(item.o)&&s.rehearsal?.items.some(([id,mark])=>id===item.o.uid&&mark===stamp(item.o));
  const was=untouched&&base.source!==s.uid&&now?{...anchor,...Object.fromEntries(props.map(k=>[k,item.o[k]]))}:anchor;
  if(now&&same(now,was)){
   if(!s.setVersion&&item&&props.some(k=>!same(item.o[k],now[k])))blocked.push(now.name+' · 本场有独立摆放，缺少可核对的共同基准');
   if(base===v&&!item)blocked.push(now.name+' · 本场已移除');
   continue
  }
  if(!item){if(now)blocked.push(was.name+' · 本场已移除');continue}
  const {o,id}=item;
  if(!still(o)){blocked.push(o.name+' · 本场有隐藏状态或动作轨');continue}
  if(!now){
   if(part.bindings.some(b=>b.item===id)||s.shots.some(c=>c.follow===id||c.target===o.name)||
      props.some(k=>!same(o[k],was[k]))||!s.custom||['letter','bag','car'].includes(id)){
    blocked.push(o.name+' · 有本场修改、引用或模板约束，不能删除');continue
   }
   delete next.items[id];if(next.sel===id)next.sel='cam';changes.push('移除 '+o.name);moved.add(id);continue
  }
  const changed=props.filter(k=>patch(o,was,now,k,o.name+' '+k));
  if(changed.length){moved.add(id);changes.push(o.name+' · '+changed.join(' / '))}
 }
 for(const [origin,{o}] of remote){
  if(before.has(origin))continue;
  if(local.has(origin)){
   if(props.some(k=>!same(local.get(origin).o[k],o[k])))blocked.push(o.name+' · 同一新物件存在不同摆放');
   continue
  }
  if(Object.keys(next.items).length>=50){blocked.push('本场物件已达上限');continue}
  const id='extra'+(++next.seq);next.items[id]={...clone(o),uid:uuid()};moved.add(id);changes.push('添加 '+o.name)
 }
 next.setVersion=v.uid;
 return {next,changes,blocked,moved}
}
function show(x){return ({left:'左',right:'右',true:'有',false:'无','':'无'})[x]??String(x)}

// Bind a first fixed version only when all affected fields already agree.
// Changes to this baseline can then be reviewed as a proper three-way merge.
export function reviewVersion(p,part,draft,rows,replan=true){
 const s=p.scenes.find(v=>v.uid===part.link);
 if(!s||p.story.parsed!==p.story.source)throw Error('请先按当前原稿分场并关联片场');
 const result=mergeLayout(p,s,draft,part);
 const report={...result,part,original:s,notes:[],protected:[],routes:[],cameras:[],sources:[],version:stamp({...draft.version,title:undefined})};
 if(!report.blocked.length)resolveLayout({...p,sets:[...p.sets||[],...draft.add]},report,rows,replan);
 const candidate={...p,scenes:p.scenes.map(t=>t===s?report.next:t)};
 for(const r of p.prints||[]){
  if(!r.refs.some(ref=>ref.stage===s.uid))continue;
  report.sources.push({r,issues:outputIssues(candidate,r,s.uid),prior:outputIssues(p,r,s.uid)})
 }
 return report
}
export function commitVersions(project,draft,reports,token){
 if(reviewStamp(project)!==token)throw Error('剧目已变化，请重新预览。未修改任何场次');
 if(!reports.length)throw Error('请先勾选已预览的场次');
 const {version,add}=draft;
 const copy=clone(project);copy.version=15;
 for(const v of add){
  if(!validName(v.title)||(copy.sets||[]).some(t=>t.site===v.site&&t.title===v.title))throw Error('请输入未使用的有效版本名');
  (copy.sets??=[]).push(clone(v))
 }
 const changed=new Set(),entries=[];
 for(const r of reports){
  const i=project.scenes.indexOf(r.original);
  if(i<0||r.part.link!==r.original.uid||!project.story.parts.includes(r.part)||r.next.uid!==r.original.uid||
     r.next.setVersion!==version.uid||r.version!==stamp({...draft.version,title:undefined})||changed.has(i)||r.blocked.length)throw Error('预览有冲突或已失效，请先核对所选场次');
  copy.scenes[i]=clone(r.next);changed.add(i);
  entries.push({part:r.part.uid,before:clone(r.original),after:content(r.next)})
 }
 copy.setUndo={set:version.uid,entries};
 const checked=decode(JSON.stringify(copy));
 for(const e of checked.setUndo.entries)e.after=content(checked.scenes.find(s=>s.uid===e.before.uid));
 return checked
}
export function restoreVersions(project,token){
 if(reviewStamp(project)!==token||!project.setUndo)throw Error('剧目已变化，请重新打开');
 const copy=clone(project);
 for(const {before,part,after} of copy.setUndo.entries){
  const i=copy.scenes.findIndex(s=>s.uid===before.uid),now=copy.scenes[i];
  if(!now||!copy.story.parts.some(q=>q.uid===part&&q.link===now.uid&&q.site===before.site)||content(now)!==after)
   throw Error(before.name+' 采用后已修改或重新关联，未撤回任何场次');
  copy.scenes[i]={...before,name:now.name,folder:now.folder}
 }
 delete copy.setUndo;
 return decode(JSON.stringify(copy))
}
