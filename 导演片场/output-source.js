import {stamp,actor} from './space-record.js';
import {itemsAt,shotStart} from './motion.js';
import {cameraAt} from './camera-motion.js';
import {orderOf,uuid} from './cuts.js';

const pick=(o,fields)=>fields.map(k=>o[k]??null);
const lights=['sun','ambient','lightDir','elevation','sunSoft','sunTemp'];
const optics=['x','y','z','yaw','tilt','mm'];
const geometry=['uid','origin','kind','asset','x','y','z','yaw','size','bodyWidth','sit','flipped','clearTop','look'];
const rig=['power','temperature','box','beam','soft','grid','tilt'];
const labels={room:'空间',light:'灯光',objects:'陈设 / 道具',cast:'表演',lens:'机位',edit:'剪辑 / 时刻'};
const style=p=>stamp(pick(p.story?.brief||{},['style','stylePrompt']));
const ratio=p=>p.story?.brief?.ratio||'16:9';
const movie=type=>type==='预演';
function fingerprint(s,type,shot){
 const video=movie(type),i=shot?s.shots.findIndex(c=>c.uid===shot):-1;
 if(shot&&i<0)return;
 const t=i<0?0:shotStart(s,i)+(type==='空镜'||type==='场景图'?0:s.shots[i].inSec||0);
 const poses=video?s.items:itemsAt(s,t),people=[],objects=[],lamps=[];
 for(const [id,o] of Object.entries(poses)){
  if(o.hide)continue;
  const row=[id,...pick(o,geometry)];
  if(o.formIndex)row.push('form',o.formIndex);
  if(video)row.push(...pick(o,['keys','moves','states']));
  if(video&&o.enterWithWalk)row.push('enterWithWalk');
  if(o.kind==='lamp')lamps.push([...row,...pick(o,rig)]);
  else if(actor(o)){if(video||type==='分镜')people.push(row)}
  else objects.push(row)
 }
 const cameras=video?(shot?[i]:orderOf(s)).map(k=>s.shots[k]):[cameraAt(s,t,i)];
 return {stage:s.uid,shot,set:s.setVersion||'',time:t,
  room:stamp(pick(s,['template','kit','shell'])),light:stamp([pick(s,lights),lamps]),
  objects:stamp(objects),cast:stamp(people),
  lens:stamp(cameras.map(c=>pick(c,video?[...optics,'uid','frames','follow']:optics))),
  edit:stamp([t,video?cameras.map(c=>pick(c,['uid','sec','inSec','outSec'])):null])}
}
// Construct at render time, not when a file picker / model eventually returns.
export function outputSource(p,type,scenes,shot,mode,width,height,fps=0,scope='one'){
 return {uid:uuid(),type,mode,width,height,fps,scope,ratio:ratio(p),style:style(p),date:new Date().toISOString(),
  refs:scenes.map(s=>fingerprint(s,type,shot||''))}
}
export function saveOutput(p,record,name,version){
 if(!record||p.prints?.some(r=>r.uid===record.uid))return;
 const copy={...record,name,...(version?{version}: {})};
 readPrints([copy]);
 (p.prints??=[]).push(copy);p.version=15
}
export function outputIssues(p,r,stage){
 const issues=new Set();
 if(r.ratio!==ratio(p))issues.add('画幅');
 if(r.type==='场景图'&&r.style!==style(p))issues.add('风格');
 if(['all','linked'].includes(r.scope)){
  const order=r.scope==='all'?p.scenes.map(s=>s.uid):p.story?.parts.map(q=>q.link).filter(Boolean)||[];
  if(stamp(order)!==stamp(r.refs.map(v=>v.stage)))issues.add('场序')
 }
 for(const ref of r.refs){
  if(stage&&ref.stage!==stage)continue;
  const s=p.scenes.find(t=>t.uid===ref.stage),current=s&&fingerprint(s,r.type,ref.shot);
  if(!current){issues.add(s?'原镜头缺失':'原片场缺失');continue}
  for(const k of Object.keys(labels))if(current[k]!==ref[k])issues.add(labels[k])
 }
 return [...issues]
}
export function readPrints(list){
 const check=ok=>{if(!ok)throw Error('取景来源记录无效')};
 const id=v=>typeof v==='string'&&/^[\w-]{1,80}$/.test(v);
 const sig=v=>typeof v==='string'&&/^[0-9a-z]{1,8}(\.[0-9a-z]{1,8}){2}$/.test(v);
 const text=v=>typeof v==='string'&&v.length<=512;
 const seen=new Set();check(Array.isArray(list));
 return list.map(r=>{
  const {uid,type,mode,width,height,fps,scope,ratio,style,date,name,version,model}=r;
  check(id(uid)&&!seen.has(uid)&&['预演','空镜','场景图','分镜'].includes(type)&&['one','scene','linked','all'].includes(scope));
  seen.add(uid);
  check(['white','original','cast'].includes(mode)&&[width,height].every(n=>Number.isInteger(n)&&n>0&&n<=16384));
  check(Number.isInteger(fps)&&fps>=0&&fps<=120&&text(name)&&text(ratio)&&sig(style)&&text(date)&&Number.isFinite(Date.parse(date)));
  check(version===undefined||id(version));check(model===undefined||text(model));
  check(Array.isArray(r.refs)&&r.refs.length>0&&(scope!=='one'||r.refs.length===1)&&(type==='预演'||scope==='one'));
  const refs=r.refs.map(v=>{
   const {stage,shot,set,time}=v;
   check(id(stage)&&(scope==='one'?id(shot):shot==='')&&(set===''||id(set))&&Number.isFinite(time)&&time>=0&&time<=720);
   const out={stage,shot,set,time};
   for(const k of Object.keys(labels)){check(sig(v[k]));out[k]=v[k]}
   return out
  });
  return {uid,type,mode,width,height,fps,scope,ratio,style,date,name,refs,...(version?{version}:{}),...(model?{model}:{})}
 })
}
