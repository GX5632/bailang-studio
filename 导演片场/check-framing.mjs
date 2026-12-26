import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {generate,libraryRows} from './check-reflow.mjs';
import {stageIO} from './check-stage-io.mjs';
import {initialRecord,actor} from './space-record.js';
import {planReflow,changesOf,acceptReflow,selectedStage,chooseChange,addPickup} from './space-reflow.js';
import {reviewCut} from './space-framing.js';
import {cutAt,cutLength} from './cuts.js';
import {decode,pointAt} from './project.js';
import {scaleDefaults} from './scale.js';
import {primitives} from './space-intent.js';
import {sample} from './motion.js';
import {cameraAt} from './camera-motion.js';

const file=p=>new URL(p,import.meta.url);
const stage=p=>p.scenes.find(t=>t.uid===p.story.parts[0].link);
const all=t=>new Set(changesOf(t).map(r=>r.uid));
const reopen=p=>decode(JSON.stringify(p));
const byId=rows=>new Map([...rows,...primitives].map(r=>[r.id,r]));
const track=(time,x,z)=>({time,x,y:0,z,yaw:0});
const camera=(uid,target,x,z,sec)=>({uid,name:target+'近景',framing:'近景',target,x,y:1.47,z,sec,mm:46,tilt:0,yaw:0});
// Synthetic sightline: a second performer crosses between the first and
// their lens in mid-take, then stays outside the second lens. Reverse
// those two cuts. The third camera is independently hand-authored.
function fixture(rows){
 const text='第1集 等候\n\n1-1 排练室 内 日\n人物：向南、何青\n△ 两人等候通知。\n\n1-2 休息区 内 夜\n人物：向南\n△ 向南坐下。';
 const p=generate(text,rows),s=stage(p),part=p.story.parts[0];
 s.shell={w:8,d:7,h:3,door:'left',window:true};
 for(const o of Object.values(s.items))if(!o.hide&&o.kind!=='lamp'){
  if(actor(o))Object.assign(o,{x:o.name==='向南'?0:-1.5,y:0,z:o.name==='向南'?0:1.24,yaw:0});
  else o.hide=true
 }
 s.shots=[camera('first','向南',0,2.6,4),camera('second','何青',-1.5,3.55,3),camera('third','向南',0,2.6,2)];
 s.cut=['second','first','third'];s.at=0;s.sel='cam';
 s.rehearsal=initialRecord(s,part,byId(rows));
 const cross=Object.values(s.items).find(o=>o.name==='何青'&&!o.hide);
 cross.keys=[track(0,-1.5,1.24),track(4,1.5,1.24),track(7,1.5,1.24)];
 Object.assign(s.shots[0],{inSec:.6,outSec:3.4});
 Object.assign(s.shots[1],{inSec:.45,outSec:2.8});
 s.shots[2].yaw=155;s.shots[2].note='手调镜';s.shots[2].mm=63;
 return reopen(p)
}
function verify(next,old,part,rows){
 assert.deepEqual(next.items,old.items);assert.deepEqual(next.cut,old.cut);
 assert.deepEqual(next.shots[2],old.shots[2]);
 assert.deepEqual(next.shots.map(c=>[c.uid,c.target,c.sec,c.inSec,c.outSec]),old.shots.map(c=>[c.uid,c.target,c.sec,c.inSec,c.outSec]));
 assert.equal(cutLength(next),cutLength(old));
 for(const i of [0,1]){
  const report=reviewCut(next,i,part,byId(rows),16/9,null,false);
  assert(!report.error);assert.deepEqual(report.issues,[]);
  assert.notDeepEqual(next.shots[i],old.shots[i])
 }
}
export function framingData(){
 const rows=libraryRows(),p=fixture(rows),part=p.story.parts[0],s=stage(p);
 const raw=JSON.stringify(p),plan=planReflow(p,part,rows);
 assert.equal(JSON.stringify(p),raw);
 assert.deepEqual(plan.reports.map(r=>r.i),[1,0,2]);
 const [crop,block,locked]=plan.reports;
 assert.equal(crop.start,0);assert.equal(crop.from,4.45);assert.equal(crop.stop,6.79);
 assert.equal(block.start,2.35);assert.equal(block.from,.6);assert.equal(block.stop,3.39);
 assert(crop.issues.some(f=>f.type==='出画'));
 const fault=block.issues.find(f=>f.type==='遮挡');
 assert(fault&&fault.from>.6&&fault.to<3.39&&fault.blocker==='何青');
 assert(locked.issues.length&&!locked.shot&&plan.shots[2].protected);
 assert(block.shot&&crop.shot);
 const selected=all(plan);
 assert.deepEqual(selectedStage(plan,new Set()),s);
 chooseChange(plan,selected,'first',false);
 assert.deepEqual(acceptReflow(p,plan,selected).shots[0],s.shots[0]);
 chooseChange(plan,selected,'first',true);
 const next=acceptReflow(p,plan,selected);
 verify(next,s,part,rows);
 const saved=structuredClone(p);
 Object.assign(stage(saved),next);
 const decoded=reopen(saved);verify(stage(decoded),s,part,rows);
 assert.equal(changesOf(planReflow(decoded,decoded.story.parts[0],rows)).length,0);
 const pickup=addPickup(plan,selected,locked.ids[0]);
 const withExtra=acceptReflow(p,plan,selected);
 assert.equal(withExtra.cut.at(-1),pickup);
 assert.deepEqual(withExtra.shots[2],s.shots[2]);
 assert.equal(withExtra.shots.length,4);
 assert.deepEqual(cutAt(s,.5),{i:1,time:4.95});

 const test=(t,i=0,ratio=16/9)=>reviewCut(t,i,part,byId(rows),ratio);
 const short=structuredClone(s);short.shots[0].outSec=1.1;
 assert(!test(short).issues.length,'excluded action still flagged');
 const follow=structuredClone(s);
 follow.shots[0]={...camera('first','何青',-1.5,3.55,4),follow:crop.ids[0]};
 assert(!test(follow).issues.length);
 const third=structuredClone(s);
 const start=third.shots[2];
 start.frames=[0,.93,1.99].map(time=>({...camera('third','向南',0,2.6,2),yaw:time===.93?80:0,time,ease:'linear'}));
 const moving=test(third,2);
 assert(moving.issues.length&&moving.issues.some(f=>f.from>7&&f.to<8.99));
 const story=structuredClone(p);stage(story).shots[2]=start;
 assert(!planReflow(story,story.story.parts[0],rows).reports.find(r=>r.i===2).shot);
 const hidden=structuredClone(s);hidden.items[block.ids[0]].hide=true;
 assert.match(test(hidden).error,/缺失/);
 const enclosed=structuredClone(s);
 enclosed.items.extra20={kind:'box',name:'遮挡物',size:3,x:0,y:1,z:0,yaw:0};
 const impossible=test(enclosed);
 assert(impossible.issues.some(f=>f.blocker==='遮挡物')&&!impossible.shot,'an enclosed target should require manual review');
 const multi=structuredClone(s);multi.items[crop.ids[0]].name='向南';assert.match(test(multi).error,/不唯一/);
 const prop=structuredClone(s);
 const box={kind:'box',name:'纸箱',uid:'box',x:-1.1,y:0,z:-1,yaw:0,...scaleDefaults('box'),keys:[track(0,-1.1,-1),track(4,1.1,-1)]};
 prop.items.extra10=box;prop.seq=Math.max(10,prop.seq);
 const c=prop.shots[0];c.target=box.name;c.framing='特写';c.x=-1.1;c.z=.35;c.y=.82;pointAt(c,-1.1,.26,-1);
 const object=test(prop,0,9/16);
 assert(object.issues.some(f=>f.type==='出画')&&object.shot,'unresolved portrait prop');
 prop.shots[0]=object.shot;assert.deepEqual(test(prop,0,9/16).issues,[]);
 const corridor=generate('第1集 碰面\n\n1-1 学校走廊 内 日\n人物：齐宁\n△ 齐宁从楼梯口走到公告栏前。',rows);
 const hall=stage(corridor),person=Object.values(hall.items).find(t=>actor(t)&&!t.hide);
 const shot=hall.shots.find(t=>t.target===person.name);
 assert(shot);
 const t=hall.shots.indexOf(shot);
 const at=sample(person,0);Object.assign(shot,{yaw:180,x:at.x,z:at.z+2.5});
 const report=reviewCut(hall,t,corridor.story.parts[0],byId(rows),16/9);
 assert(report.issues.length&&report.shot,'corridor correction');
 assert(Number.isFinite(cameraAt(hall,report.from,t).mm));
 console.log('PASS trimmed edit, order, mid-shot block, crop, reframe, manual lens and path, pan, follow, vertical prop, corridor, pickup, missing and ambiguous subjects')
}
export async function framingCase(page,web=false){
 const {open,snapshot,saveReopen}=stageIO(page,web),rows=libraryRows(),errors=[];
 const click=sel=>page.locator(sel).first().click();
 page.on('pageerror',e=>errors.push(e.message));
 await open(fixture(rows));
 const p=await snapshot(),s=stage(p);
 const review=async()=>{
  await click('[data-page=script]');await click('[data-part="0"]');await click('#reflowStage');
  await page.waitForFunction(()=>document.querySelector('#flowList p')||document.querySelector('#flowStatus.warn'));
  assert.equal(await page.isDisabled('#flowApply'),false,await page.innerText('#reflow'));
  assert.deepEqual(await page.locator('#flowShots button').evaluateAll(a=>a.map(b=>b.dataset.cam)),['1','0','2']);
  assert.match(await page.innerText('#flowReview'),/已保护/);
  assert.equal(await page.locator('[data-switch="2"]').count(),0);
  await click('[data-jump="1"]');
  assert.match(await page.innerText('#flowShot'),/CAM 02.*表演 4\.45/);
  await click('[data-jump="0"]');
  assert.match(await page.innerText('#flowShot'),/CAM 01/);
  assert.match(await page.innerText('#flowEvidence'),/实景取样/);
  const visibility=await page.innerText('#flowEvidence');
  const percents=[...visibility.matchAll(/(\d+)%/g)].map(m=>+m[1]);
  assert(percents.length===2&&percents[0]<80&&percents[1]>=90,visibility);
  console.log('SILHOUETTE',web?'web':'file',percents)
 };
 await review();
 if(!web&&process.argv.includes('--shot')){
  fs.mkdirSync(file('../outputs/'),{recursive:true});
  await page.screenshot({path:fileURLToPath(file('../outputs/原剪辑构图检查.png'))})
 }
 await click('[data-switch="0"]');assert(!await page.isChecked('[data-change="first"]'));
 await click('[data-switch="0"]');assert(await page.isChecked('[data-change="first"]'));
 await click('#flowReview [data-pickup][data-source="0"]');
 assert(!await page.isChecked('[data-change="first"]'));
 assert.equal(await page.locator('#flowShots button').count(),4);
 assert.match(await page.innerText('#flowShot'),/CAM 04/);
 await click('#reflow [data-close]');await click('#editStage');
 const canceled=stage(await snapshot());assert.deepEqual(canceled.shots,s.shots);
 await review();await click('#flowApply');await page.waitForSelector('#reflow',{state:'hidden'});
 const after=stage(await snapshot());verify(after,s,p.story.parts[0],rows);
 await click('#undo');const undo=stage(await snapshot());
 assert.deepEqual(undo.shots,s.shots);assert.deepEqual(undo.items,s.items);assert.deepEqual(undo.rehearsal,s.rehearsal);
 await click('#redo');const final=await saveReopen(await snapshot());
 verify(stage(final),s,p.story.parts[0],rows);
 assert.deepEqual(stage(final).rehearsal,after.rehearsal);
 assert.deepEqual(final.scenes.filter(t=>t.uid!==s.uid),p.scenes.filter(t=>t.uid!==s.uid));
 assert.deepEqual(errors,[]);
 console.log('PASS',web?'web':'file','actual cut comparison, keep original, cancel, undo, redo, protected camera and performance, scene isolation, reopen')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(!process.argv.includes('--ui'))framingData();
 if(!process.argv.includes('--data')){
  const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000);
   await page.goto(file('百浪 · 导演片场.html').href+'#studio');
   await framingCase(page)
  }finally{await browser.close()}
 }
}
