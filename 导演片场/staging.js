import {scaleDefaults} from './scale.js';
import {itemsAt,round,sample} from './motion.js';
import {insertFrame,lastTime} from './camera-motion.js';
import {quickCompose,quickSizes} from './composition.js';
import {known,unitNames} from './atlas.js';
const actor=o=>o.kind==='a'||o.kind==='b';
export function timeLight(s,part){
 if(!part?.info||s.custom)return;
 if(/夜|晚间|凌晨|night/i.test(part.when)){
  Object.assign(s,{sun:19,ambient:38,sunTemp:7200,elevation:19,sunSoft:true});
  Object.assign(s.items.key,{hide:false,power:62,temperature:3400})
 }else if(/黄昏|傍晚|薄暮|日落|黎明/.test(part.when))Object.assign(s,{sun:63,ambient:64,sunTemp:3400,elevation:15})
}
export function castActors(s,part,design){
 const units=Object.values(s.items),cast=units.filter(actor);
 const visible=part.people.filter(n=>!part.info?.assets?.some(a=>a.name===n&&a.voiceOnly));
 const add=o=>{if(Object.keys(s.items).length<50)s.items['extra'+(++s.seq)]=o};
 const reserved=new Set();
 const voiceFree=visible.map(n=>{
  const body=design?.get(n)?.body;
  const available=cast.filter(o=>!reserved.has(o)&&(!body||o.kind===body.kind));
  const slot=available.find(o=>o.name===n&&!o.hide)||available.find(o=>o.name===n)||(body&&available[0]);
  if(slot)reserved.add(slot);
  return slot
 });
 for(const o of cast)o.hide=true;
 for(const [i,n] of visible.entries()){
  const match=voiceFree[i]||cast.find(o=>o.hide&&!reserved.has(o));
  const body=design?.get(n)?.body;
  if(match&&(!body||body.kind===match.kind)){match.name=n;delete match.hide;if(body)Object.assign(match,body)}
  else{
   // The two built-in slots have immutable kinds in the file format.
   // Reuse the vacant mark, leaving its incompatible model hidden.
   const mark=match&&!reserved.has(match)?{x:match.x,y:match.y,z:match.z,yaw:match.yaw,...(match.sit?{sit:true}:{})}:
    {x:(i%4-1.5)*.84,y:0,z:1.29+Math.max(0,Math.floor((i-2)/4))*.83,yaw:170};
   if(match)reserved.add(match);
   add({name:n,...mark,...(body||{kind:i%2?'b':'a',...scaleDefaults(i%2?'b':'a')})})
  }
 }
 if(visible.some(n=>!Object.values(s.items).some(o=>actor(o)&&!o.hide&&o.name===n)))
  throw Error('本场没有足够的演员位置，请先精简陈设')
}
function castScene(s,part,design){
 castActors(s,part,design);
 const units=Object.values(s.items);
 const add=o=>{if(Object.keys(s.items).length<50)s.items['extra'+(++s.seq)]=o};
 const tables={'unit:书案':.84,'unit:餐桌':.84,'unit:方桌':.84,bench:.489,table:.49,cafeTable:.75,chiefDesk:.79,officeDesk:.77,lectern:1.068};
 const desk=units.filter(o=>!o.hide&&tables[o.kind]).sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z))[0];
 let small=0,big=0;
 for(const name of part.props){
  const existing=Object.values(s.items).find(o=>!actor(o)&&o.name===name);
  if(existing){delete existing.hide;continue}
  const kind=/蓝.*信封/.test(name)?'blueEnvelope':/信封|信件/.test(name)?'letter':/手机|移动终端/.test(name)?'phone':/书包|背包/.test(name)?'bag':/报告|文件|合同/.test(name)?'report':/咖啡杯|茶杯|水杯/.test(name)?'cup':Object.hasOwn(known,name)?known[name]:unitNames.includes(name)?'unit:'+name:null;
  if(!kind)continue;
  const tiny=['unit:木匣','unit:账册','letter','blueEnvelope','phone','report','cup'].includes(kind);
  const obj={kind,name,x:0,y:0,z:0,yaw:0,...scaleDefaults(kind)};
  if(tiny&&desk&&small<3){
   const rad=desk.yaw*Math.PI/180,dx=small===0?0:small===1?.28:-.28,dz=desk.kind==='cafeTable'?-.19:0;
   obj.x=desk.x+dx*Math.cos(rad)+dz*Math.sin(rad);obj.yaw=desk.yaw;
   obj.y=desk.y+tables[desk.kind]*desk.size+.002;obj.z=desk.z+dz*Math.cos(rad)-dx*Math.sin(rad);small++
  }else{obj.x=(big%4-1.5)*.76;obj.z=1.07+.84*Math.floor(big/4);big++}
  add(obj)
 }
}
export function stageDrafts(s,part,ratio=16/9,cast=false,resolve,design){
 if(part.info||cast)castScene(s,part,design);
 const source=s.shots[0];let t=0;
 const seed=Object.fromEntries(['x','y','z','yaw','tilt','mm'].map(k=>[k,source[k]]));
 s.shots=part.drafts.map(c=>{
  let pose=seed;
  const start=t;
  const objects=Object.values(itemsAt(s,t)).filter(o=>!o.hide&&o.kind!=='lamp');
  t=Number((t+c.sec).toFixed(2));
  const actors=objects.filter(o=>['a','b'].includes(o.kind));
  const matched=resolve?resolve(objects,c.target):objects.filter(o=>o.name===c.target);
  const subject=matched.length===1?matched[0]:null,size=quickSizes.indexOf(c.framing);
  // An unknown actor must never be silently mapped to a different performer.
  if(size>=0&&subject){
   try{pose=quickCompose(seed,[subject],size,actors.find(o=>o!==subject),s.location,c.mm,ratio)}catch{pose=seed}
  }else if(resolve&&actors.length&&!matched.length){
   // A missing insert cannot use a telephoto lens on the empty centre of a wide shot.
   // Keep its intended subject in the draft. Use the ensemble until the prop is supplied.
   try{
    pose=quickCompose(seed,actors,size===0?0:1,null,s.location,Math.min(32,c.mm),ratio);
    if(c.target!=='空间')c.note=[c.note,'主体待核对，暂用人物全景'].filter(Boolean).join('　');
    c.mm=pose.mm
   }catch{pose=seed}
  }
  const shot={...pose,...c};
  if(resolve&&subject&&actor(subject)&&!shot.frames&&!shot.follow){
   const person=Object.values(s.items).find(o=>!o.hide&&actor(o)&&o.name===subject.name);
   if(person?.keys?.length){
    const times=person.keys.filter(k=>k.time>start&&k.time<t-.01).map(k=>round(k.time-start));
    times.push(lastTime(shot));
    const aims=times.map(time=>({time,p:sample(person,start+time)}));
    if(aims.some(({p})=>Math.hypot(p.x-subject.x,p.z-subject.z)>.15)){
     for(const {time,p} of aims){
      const frame=insertFrame(shot,time),dx=shot.x-p.x,dz=shot.z-p.z;
      frame.yaw=round(Math.atan2(dx,dz)*180/Math.PI);
      frame.tilt=round(Math.max(-89,Math.min(89,Math.atan2(p.y+subject.size*(size<2?.9:1.39)-shot.y,Math.hypot(dx,dz))*180/Math.PI)))
     }
    }
   }
  }
  return shot
 });
 s.at=0;s.sel='cam';delete s.cut;delete part.drafts
}
