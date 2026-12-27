// Deterministic provider fixture. Drive the same parser, solver, staging UI and reader as the workbench.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {identify} from './cuts.js';
import {createProject,decode,pointAt} from './project.js';
import {planScript,library} from './space-intent.js';
import {generateSite,acceptSpaces} from './script-space.js';
import {decompose} from './pipeline.js';
import {itemsAt,sample,shotStart} from './motion.js';
import {reviewCut} from './space-framing.js';
import {shotEvidence} from './shot-review.js';
import {scoreScene} from './shot-intent.js';
import {planReflow} from './space-reflow.js';
import {shotProtected} from './space-record.js';
import {stageIO} from './check-stage-io.mjs';
import {placeStates} from './space-actions.js';
import {forms} from './table-forms.js';
import {model} from './set.js';
import {Box3,Vector3} from 'three';

const file=p=>new URL(p,import.meta.url);
// One source clause, two names and several predicates. A reversed cue must not create a reciprocal action.
const readCues=(line,plays=[])=>scoreScene({p:{people:['店员','旅客'],props:['钥匙','房卡'],lineIds:['one'],lines:[line],
 drafts:[{refs:['one'],plays}]},wants:new Map()}).beats.map(b=>[b.actor,b.action,b.to]);
assert.deepEqual(readCues('店员望向旅客并拿起钥匙。',[
 {actor:'旅客',action:'turn',to:'店员'},{actor:'店员',action:'turn',to:'钥匙'},{actor:'店员',action:'hand',to:''}
]),[['店员','turn','旅客'],['店员','hand','钥匙']]);
assert.deepEqual(readCues('旅客将房卡放下，店员转向旅客。'),[['旅客','hand','房卡'],['店员','turn','旅客']]);
assert.deepEqual(readCues('店员要求旅客拿起钥匙。'),[]);
assert.deepEqual(readCues('旅客抬手。'),[['旅客','hand','']]);
const manifest=JSON.parse(fs.readFileSync(file('../本地双端/data/objects/models/releases/'+library.release+'/manifest.json')));
const rows=manifest.assets.filter(a=>!a.testOnly).map(a=>({...a,ref:{release:library.release,id:a.id,rev:a.rev,sha:a.sha256}}));
const lines=['第1场 小餐厅 内 日','△ 餐桌上摊着青纹样片和银纹样片。阿岚独自等待。','△ 乔远推门走进来。','△ 阿岚犹豫片刻伸手按住青纹样片。','△ 乔远望向阿岚。','乔远：寄存的印章呢？','△ 阿岚并没有拿起印章。'];
const name=n=>({name:n,detail:n});
const people=['阿岚','乔远'].map(name);
const props=['青纹样片','银纹样片','印章'].map(n=>({...name(n),tableShape:'sheet'}));
const fact={start:1,episode:'第1集',place:'小餐厅',space:'内',when:'日',goal:'确认样片',turn:'提及印章',continuity:'一人入场',people,props};
const actor={actor:'阿岚',to:'青纹样片',action:'hand',phase:'late',line:4};
const shot=(target,from,to,framing,plays=[])=>({target,from,to,framing,description:lines[to-1],name:target+framing,mm:framing==='特写'?68:32,sec:5,intention:'沿用视线',plays});
const shots=[shot('空间',1,2,'全景'),shot('乔远',3,3,'中景'),shot('阿岚',4,4,'中景',[actor]),shot('青纹样片',4,4,'特写',[actor]),shot('乔远',5,5,'近景'),shot('银纹样片',6,7,'特写',[{...actor,line:7,to:'印章'}])];
const script={actions:[2,3,4,5,7].map(line=>({line,text:lines[line-1]})),dialogueLines:[6],template:6,blocking:'两人隔桌',shots};
const reply=[{scenes:[fact]},{idea:'物件交接',genre:'悬疑',audience:'成人',hook:'去向不明',synopsis:'两人碰面',episodes:[{title:'第1集',outline:'一场碰面'}]},script,{redo:[],issues:[],summary:'保留未明信息'}];
let index=0;
const project=createProject('样片交接');
project.story=await decompose(lines.join('\n'),{ratio:'16:9'},async prompt=>{
 assert.ok(index<4,prompt.slice(-145));
 if(index===0)assert.match(prompt,/tableShape/);
 if(index===2)assert.match(prompt,/plays/);
 return JSON.stringify(reply[index++])
});
identify(project);
const source=decode(JSON.stringify(project));
assert.equal(source.story.parts[0].drafts[2].plays[0].phase,'late');
assert.ok(!source.story.parts[0].drafts[5].plays);
const plan=planScript(source,rows),site=plan.sites[0];
site.result=generateSite(plan,site);
const take=site.result[0];
console.log('取景复核',take.notes.join(' / '));
const output=acceptSpaces(plan).project;
const reopen=decode(JSON.stringify(output)),s=reopen.scenes[reopen.active],p=reopen.story.parts[0];
const role=n=>Object.entries(s.items).find(([,o])=>!o.hide&&o.name===n);
assert.deepEqual(s,output.scenes[output.active]);
const [first,a]=role('青纹样片'),[second,b]=role('银纹样片');
assert.notEqual(first,second);assert(a.standin&&b.standin);
assert.notEqual(a.formIndex,b.formIndex);
assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.16);
assert.equal(p.bindings.find(r=>r.name===a.name).item,first);
assert.equal(p.bindings.find(r=>r.name===b.name).item,second);
assert.equal(role('印章'),undefined);
const [id,guest]=role('乔远');
assert(itemsAt(s,4.99)[id].hide&&!itemsAt(s,5)[id].hide);
assert.equal(guest.keys.find(k=>k.action==='walk'||k.action==='run').time,5);
const performer=role('阿岚')[1],gesture=performer.keys.filter(k=>k.action==='hand');
assert.equal(gesture.length,1);assert(gesture[0].time>12&&gesture[0].time<15);
assert(Math.hypot(gesture[0].touch.x-a.x,gesture[0].touch.z-a.z)<.01);
assert(!s.shots[3].plays);
assert.equal(s.shots[4].plays[0].action,'turn');
assert.deepEqual(s.shots.map(c=>[c.sec,c.uid]),source.story.parts[0].drafts.map(c=>[c.sec,c.uid]));
const inspect=(stage,i,solve=false)=>reviewCut(stage,i,p,plan.byId,16/9,null,solve);
for(let i=0;i<s.shots.length;i++){
 const r=inspect(s,i);
 assert(!r.error,r.error);assert.deepEqual(r.issues,[]);
 if(i===2){
  assert(r.ids.includes(first)&&r.ids.length===2);
  assert.deepEqual(shotEvidence(s,i,p,plan.byId,r).warnings,[])
 }
 if(i===3)assert(shotEvidence(s,i,p,plan.byId,r).proxies.length===1)
}
const trim=structuredClone(s);trim.shots[2].outSec=1;
assert(shotEvidence(trim,2,p,plan.byId,inspect(trim,2)).warnings.some(m=>m.includes('镜内无对应动作')));
const copy=structuredClone(reopen),work=copy.scenes[copy.active],item=work.items[first],cam=work.shots[3];
assert(!shotProtected(work,cam));
cam.y=item.y+.01;cam.z=item.z+6;cam.x=item.x;cam.mm=22;pointAt(cam,item.x,item.y,item.z);
const bad=inspect(work,3,true);
assert(bad.issues.some(t=>t.type==='特写主体过小')&&bad.issues.some(t=>t.type==='俯角不足')&&bad.shot);
assert(shotProtected(work,cam));
const lead=Object.values(work.items).find(o=>o.name==='阿岚'&&!o.hide);
lead.keys[0].yaw+=lead.keys[0].yaw>0?-1:1;
const old=JSON.stringify(work);
const revision=planReflow(copy,copy.story.parts[0],rows);
assert(revision.shots[3].protected&&!revision.shots[3].next);
assert(revision.items.find(r=>r.uid===lead.uid).protected);
assert.equal(JSON.stringify(work),old);
work.items[first].hide=true;
assert.match(inspect(work,3).error,/隐藏/);
const broken=structuredClone(output);
broken.scenes[broken.active].shots[2].plays[0].action='unknown';
assert.throws(()=>decode(JSON.stringify(broken)));
for(const [shape,[,expected]] of Object.entries(forms)){
 const bounds=new Box3().setFromObject(model('form_'+shape)),size=bounds.getSize(new Vector3()).toArray();
 assert(size.every((n,i)=>Math.abs(n-expected[i])<.002),shape+' size '+size);
 assert(Math.abs(bounds.min.y)<.001,shape+' base')
}
// State changes must follow actions, even when a neutral insert appears first.
const state={items:{prop:{kind:'atom',asset:{id:'display'},name:'显示器'}},shots:[{sec:4,target:'显示器',refs:['before']},{sec:3,target:'操作员',refs:['change']},{sec:6,target:'显示器',refs:['after']}]};
const event={state:true,value:{flipped:true},line:{line:2,text:'翻转'}};
placeStates({s:state,notes:[],acts:[{action:'hand',ref:'change',shot:2,to:'显示器',time:6.15}]},
 [{name:'显示器',initial:false,changes:[event],line:event.line}],{lineIds:['before','change','after'],props:['显示器'],drafts:[{}]});
assert.equal(state.items.prop.states[0].time,6.15);
console.log('PASS provider fixture, separate instances, entrance, disallowed cues, phase, state, camera coverage, edits and reopen');
if(!process.argv.includes('--data')){
 const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1480,height:920}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(17000);
  await page.goto(file('百浪 · 导演片场.html').href+'#studio');
  const {open,snapshot,saveReopen}=stageIO(page,false);
  await open(source);
  await page.click('[data-page=script]');await page.click('#buildSpaces');
  const show=async()=>page.waitForSelector('#spaces canvas:visible');
  await show();
  const role=page.locator('#spaces select[data-option="proxy"]').first();
  await role.selectOption('none');await show();
  assert.match(await page.innerText('#spaceShots'),/待核对/);
  await role.selectOption('auto');await show();
  const capture=async n=>{
   if(process.argv.includes('--shots')){
    fs.mkdirSync(file('../outputs/逐镜一致性/'),{recursive:true});
    await page.locator('#spaceScreen canvas').screenshot({path:fileURLToPath(file('../outputs/逐镜一致性/'+n+'.png'))})
   }
  };
  await page.locator('#spaceSettings button[data-action-time]').first().click();
  await page.waitForSelector('#spaceShots [data-shot="2"].on');await capture('动作时刻');
  for(const n of [0,1,3,4,5]){
   await page.click('#spaceShots [data-shot="'+n+'"]');await show();
   if(n===3)assert.match(await page.innerText('#spaceSourceLine'),/白模替身/);
   await capture('机位'+(n+1))
  }
  await page.click('#spaceApply');await page.waitForSelector('#spaces',{state:'hidden'});
  await page.click('[data-page=studio]');
  const before=await snapshot(),after=await saveReopen(before);
  assert.deepEqual(after.scenes[after.active],before.scenes[before.active]);
  assert.equal(after.scenes[after.active].shots[2].plays[0].phase,'late');
  assert.deepEqual(errors,[]);
  console.log('PASS visible director controls, timed camera preview, apply, download and reopen')
 }finally{await browser.close()}
}
