// The screenplay, not the camera description or dialogue, supplies the physical evidence.
import {dialogue} from './script-data.js';

const meta=/^(?:出场人物|出场角色|人物|角色|演员|道具|物品|陈设|场景|地点|时间|标题|剧名|作者|场次|重要道具|旁白|画外音|独白|字幕|屏显|音效|音乐|VO|OS)\s*[：:]/i;
export const physicalLine=t=>!!t&&!meta.test(t)&&!dialogue(t);
export const absent=/(?:未曾|并未|并不|没有|没能|不曾|不再|还没|未能|不肯|不敢|拒绝|不想|不要|并无|不见|找不到|看不见|消失|空无|记得|提及|怀念|想起|回忆|梦见|仿佛|如果|假如|打算|准备|想要|正要|差点|即将|将要|(?:不|没|未)(?=向|走|去|动|看|抬|拿|转|伸|碰|打开|靠近|在|见))/;
const clauses=t=>t.replace(/“[^”]*”|「[^」]*」|"[^"]*"/g,'').split(/[。；！？，,;!?]/).map(t=>t.trim()).filter(Boolean);
export const allowed=(p,n)=>!p.info?.assets?.some(a=>a.name===n&&a.voiceOnly)&&
 (!p.relay?.props?.some(a=>a.name===n)||p.relay.props.some(a=>a.name===n&&a.scope==='seen'));
export const offsetLine=(p,c)=>[...new Set([...(c.refs||[]),c.beatId].filter(Boolean))].map(id=>p.lineIds?.indexOf(id)??-1).filter(i=>i>=0);
export function propEvidence(p,name){
 if(!p.props.includes(name)||!allowed(p,name))return [];
 return p.lines.flatMap((t,i)=>physicalLine(t)&&t!==p.head?clauses(t).filter(s=>s.includes(name)&&!absent.test(s)).map(text=>({text,line:i+1})):[])
}
const actions={
 walk:/走向|走到|走近|移步到|跑向|跑到|奔向|来到|退到|冲到|冲向|赶到|赶往|去往|绕到|迈向|靠近/,
 turn:/望向|看向|转向|转身|回头|盯着|注视|凝视|打量|目光落在|看着|面向|回望/,
 hand:/伸手|抬手|挥手|指向|拿起|拿过|拿出|放下|放回|搁下|递给|接过|递出|举起|按住|拾起|抓起|端起|摊开|合上|翻开|翻扣|翻正|打开|掀开|扣下|点按|提起|触碰|摸到/
};
export const actLabels={walk:'走近',turn:'转向',hand:'示意'};
const landmark=t=>/窗边|窗前|窗旁|窗台|窗外|窗下|窗口/.test(t)?'window':/入口|门口|门边|门前|门旁|门外/.test(t)?'door':'';
const namesIn=(list,t)=>list.filter(n=>n&&t.includes(n)).sort((u,v)=>t.indexOf(u)-t.indexOf(v)||v.length-u.length);
const phaseFor=t=>/突然|猛地|迅速|立刻|急忙|飞快/.test(t)?'early':/停顿|片刻|迟疑|犹豫|半晌|终于|缓缓/.test(t)?'late':'middle';
// Bind performer and object to the same predicate for both model checks and local inference.
// A name after the verb cannot by itself supply an extra performer or reverse the gaze.
function clauseEvents(p,q){
 if(absent.test(q))return [];
 const actor=namesIn(p.people,q)[0];
 if(!actor||!allowed(p,actor))return [];
 const rest=q.slice(q.indexOf(actor)+actor.length);
 const hits=Object.entries(actions).map(([action,re])=>({action,m:re.exec(rest)})).filter(e=>e.m).sort((a,b)=>a.m.index-b.m.index);
 if(!hits.length)return [];
 const lead=rest.slice(0,hits[0].m.index);
 if(/被|要求|吩咐|命令|请求|嘱咐|示意|催促|让|劝说|看见|看到/.test(lead))return [];
 return hits.map(({action,m},k)=>{
  const after=rest.slice(m.index+m[0].length,hits[k+1]?.m.index);
  const before=rest.slice(k?hits[k-1].m.index+hits[k-1].m[0].length:0,m.index);
  const prep=before.match(/(?:把|将|朝着?|对着|向)(.+)$/)?.[1]||'';
  return {actor,action,verb:m[0],phrase:prep+' '+after}
 })
}
export function readPlay(b,check){
 check(b&&typeof b.actor==='string'&&b.actor.length>0&&b.actor.length<=28&&typeof b.to==='string'&&b.to.length<=60&&
  typeof b.ref==='string'&&/^[\w-]{1,80}$/.test(b.ref)&&Object.hasOwn(actions,b.action)&&typeof b.action==='string'&&
  ['early','middle','late'].includes(b.phase));
 return {actor:b.actor,to:b.to,action:b.action,ref:b.ref,phase:b.phase}
}
// Proposed cues cannot add a performer, play another shot's action, or use a model as a person.
export function cueFor(p,c,b,wants){
 if(!b||typeof b.action!=='string'||!Object.hasOwn(actions,b.action)||!p.people.includes(b.actor)||!allowed(p,b.actor))return;
 const to=b.to??'';
 if(typeof to!=='string'||to===b.actor||to.length>60||!allowed(p,to)||(!to&&b.action!=='hand'))return;
 const need=wants?.get(to),word=need?.word||to;
 const i=offsetLine(p,c).find(i=>{
  const t=p.lines[i];
  if(!physicalLine(t)||t===p.head||b.ref&&p.lineIds[i]!==b.ref||b.line!==undefined&&b.line!==i+1)return false;
  return clauses(t).some(q=>clauseEvents(p,q).some(e=>e.actor===b.actor&&e.action===b.action&&
   (!to?!namesIn([...p.props,...p.people],e.phrase).length:['window','door'].includes(to)?landmark(e.phrase)===to:
    (need||p.people.includes(to)||p.props.includes(to))&&e.phrase.includes(word))))
 });
 if(i===undefined)return;
 return {actor:b.actor,to:word,action:b.action,ref:p.lineIds[i],phase:['early','middle','late'].includes(b.phase)?b.phase:phaseFor(p.lines[i])}
}
// Compile once for the scene. Repeated coverage of one source event does not replay it.
export function scoreScene(scene){
 const {p,wants}=scene,shots=p.drafts||[],notes=[],all=[],used=new Set();
 const push=(i,b,origin)=>{
  const shot=i+1,c=shots[i],cue=c&&cueFor(p,c,b,wants);
  if(!cue){
   if(origin==='advice')notes.push('第 '+shot+' 镜 · 表演建议缺少同镜的动作或目标依据，未采用');
   return
  }
  const key=JSON.stringify([cue.ref,cue.actor,cue.action,cue.to]);
  if(origin==='advice'&&all.some(a=>a.ref===cue.ref&&a.action===cue.action&&a.actor===cue.actor))return;
  if(used.has(key))return;
  used.add(key);
  all.push({...cue,shot,origin})
 };
 shots.forEach((c,i)=>{for(const b of c.plays||[])push(i,b,'script')});
 for(const b of scene.beats||[])push(b.shot-1,b,'advice');
 const pool=[...new Set([...p.people,...p.props,...[...wants.values()].map(w=>w.word)])];
 const inferred=new Set();
 for(const [i,c] of shots.entries()){
  for(const j of offsetLine(p,c)){
   const ref=p.lineIds[j],line=p.lines[j];
   if(!physicalLine(line)||line===p.head||inferred.has(ref))continue;
   inferred.add(ref);
   for(const q of clauses(line)){
    for(const {actor,action,verb,phrase} of clauseEvents(p,q)){
     if(all.some(b=>b.ref===ref&&b.actor===actor&&b.action===action))continue;
     const named=namesIn(pool.filter(n=>n!==actor),phrase)[0];
     const to=named||landmark(phrase);
     if((!to&&action!=='hand')||to&&!allowed(p,to))continue;
     const target=shots.findIndex(t=>offsetLine(p,t).includes(j)&&t.description?.includes(verb)&&t.description.includes(actor));
     push(target>=0?target:i,{actor,to,action,ref,phase:phaseFor(q)},'source')
    }
   }
  }
 }
 const ordered=all.sort((a,b)=>a.shot-b.shot||p.lineIds.indexOf(a.ref)-p.lineIds.indexOf(b.ref));
 return {beats:ordered,notes}
}
export function namedItems(items,name,p,lookup){
 if(!name||!allowed(p,name))return [];
 const direct=items.filter(o=>o.name===name);
 if(direct.length)return direct;
 const aliases=items.filter(o=>{
  const r=lookup(o);
  return !o.standin&&!r?.proxy&&(!p.props?.includes(o.name)||o.name===name)&&(r?.name===name||r?.aliases?.includes(name))
 });
 return aliases
}
