import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createProject,createScene,decode} from './project.js';
import {identify} from './cuts.js';
import {prepareScript,spaceNeeds} from './space-needs.js';
import {readObservations} from './design-record.js';
import {planScript} from './space-intent.js';
import {assessSite} from './space-gaps.js';
import {generateSite,acceptSpaces} from './script-space.js';
import {stature} from './scale.js';
import {fixedSet} from './continuity.js';
import {catalog} from './catalog.js';
import {createPlan} from './direction.js';
import {castActors} from './staging.js';

const text='第1集\n第1场 社区活动室 内 日\n人物：小芹（女，9岁，身高131厘米）、阿霖（男，34岁）\n道具：信封、门票\n△ 小芹从门口穿过走廊走到柜台。阿霖望向窗外。\n小芹：仓库里有门票吗？\n△ 信封落在地上。\n第2场 河边公园 外 夜\n人物：阿霖、小芹\n△ 阿霖走向长椅。\n第2集\n第3场 社区活动室 内 黄昏\n人物：小芹\n△ 小芹推开右侧入口，望向走廊。\n';
function blank(source){
 const p=createProject('地点审查');p.scenes=[createScene(6)];p.scenes[0].shots.length=1;
 p.story={source,parsed:'',parts:[],brief:{ratio:'16:9'}};identify(p);return p
}
const occupant=(s,name)=>Object.values(s.items).find(o=>!o.hide&&o.name===name);
const stage=(p,i)=>p.scenes.find(s=>s.uid===p.story.parts[i].link);
const check=p=>decode(JSON.stringify(p));
function data(){
 const raw=blank(text),p=prepareScript(raw),d=spaceNeeds(p),[a,b]=d.places.values();
 assert.equal(raw.story.parts.length,0);
 assert.equal(d.places.size,2);
 assert.deepEqual(a.scenes.map(s=>s.n),[1,3]);assert.equal(a.fields.door.value,'right');
 assert.equal(b.fields.space.value,'外');
 assert(!a.zones.includes('仓库'));assert.deepEqual(a.scenes[0].props.map(t=>t.name),['信封']);
 assert.deepEqual(a.scenes[0].routes[0].nodes,['门口','走廊','柜台']);
 assert.deepEqual(a.scenes[0].routes[0].who,['小芹']);
 const girl=d.cast.get('小芹');
 assert.equal(girl.height,131);assert.equal(girl.age,9);assert.equal(girl.kind,'a');
 assert.deepEqual(girl.scenes,[1,2,3]);assert.equal(d.cast.get('阿霖').kind,'b');
 const reversed=spaceNeeds(prepareScript(blank(text.replace('小芹（女，9岁，身高131厘米）、阿霖（男，34岁）','阿霖（男，34岁）、小芹（女，9岁，身高131厘米）'))));
 for(const [name,actor] of d.cast)assert.deepEqual(reversed.cast.get(name).body,actor.body);
 const hand=createScene(6);castActors(hand,p.story.parts[0],d.cast);
 assert.equal(Math.round(stature(occupant(hand,'小芹'))*100),131);
 const marks=createPlan({template:hand.template,items:[],light:'日光',actors:[
  {name:'阿霖',kind:'a',size:1,x:-1,y:0,z:1,yaw:35},{name:'小芹',kind:'b',size:1,x:2,y:0,z:1,yaw:-45}
 ]},null,d.cast);
 assert.equal(occupant(marks,'小芹').x,2);assert.equal(occupant(marks,'小芹').kind,'a');
 p.registry.find(t=>t.uid===girl.id).design={height:139};
 p.registry.find(t=>t.uid===a.id).design={door:'left',areas:'服务区、接待区、柜台、门口、走廊'};
 const plan=planScript(check(p),[]);
 assert.equal(plan.sites[0].door,'left');
 for(const site of plan.sites){site.selected=true;site.result=generateSite(plan,site)}
 const done=check(acceptSpaces(plan).project);
 for(let i=0;i<3;i++)assert.equal(Math.round(stature(occupant(stage(done,i),'小芹'))*100),139);
 const prev=stage(done,0);
 prev.shots[0].mm=67;
 const original=JSON.stringify(prev);
 done.sets=[fixedSet(prev,'基础版',[])];
 const last=done.story.parts[2];last.link='';last.bindings=[];identify(done);
 done.registry.find(r=>r.uid===girl.id).design.height=147;
 const again=planScript(done,[]),t=again.sites[0];
 assert.equal(t.brief.scenes.length,2);assert.equal(t.scenes.length,1);
 const take=generateSite(again,t)[0];
 assert.equal(Math.round(stature(occupant(take.s,'小芹'))*100),147);
 assert.equal(JSON.stringify(prev),original);assert.equal(take.s.setVersion,done.sets[0].uid);
 const bad=structuredClone(done);bad.registry.find(r=>r.uid===girl.id).design.height=900;
 assert.throws(()=>check(bad),/尺度/);
 const independent=prepareScript(blank('第1场 中转仓库 内 日\n人物：老刘、女儿\n△ 老刘从卸货坪经过缓冲带到冷库。\n第2场 城市广场 外 夜\n人物：女儿、老刘\n△ 女儿没有走进候车室。'));
 const first=independent.story.parts[0];
 const hint={field:'areas',value:'低温分拣区',line:1,quote:'缓冲带'};
 first.info={assets:[{type:'people',name:'老刘',detail:'38岁，身高一米八',voiceOnly:false}],episode:'1',goal:'',turn:'',continuity:'',body:'',blocking:'',spatial:readObservations([hint,{...hint,quote:'伪造短引'}],first.lines)};
 const other=spaceNeeds(check(independent)),wh=other.places.get(first.site);
 assert(wh.zones.includes('低温分拣区'));assert.equal(first.info.spatial.length,1);
 assert.equal(other.cast.get('老刘').height,180);
 assert.deepEqual(wh.scenes[0].routes[0].nodes,['卸货坪','缓冲带','冷库']);
 assert.equal([...other.places.values()][1].scenes[0].routes.length,0);
 const campus=spaceNeeds(prepareScript(blank('第1场 区实验小学正门 外 日\n△ 学生从校门走到人行道。\n第2场 城北大学正门 外 夜\n△ 行人经过侧门。')));
 const [one,two]=campus.places.values();assert.notEqual(one.fields.traffic.value,two.fields.traffic.value);
 const blocked=assessSite(one,[{n:1,s:{shell:{w:6,d:5,h:3,door:''},items:{}}}]);
 assert(blocked.gaps.some(g=>g.type==='不可通行'));
 assert(blocked.gaps.some(g=>g.type==='缺资料'));
 assert(assessSite(a,[],new Map()).gaps.some(g=>g.type==='缺模型'));
 const wall=catalog.find(t=>t.open&&t.shell==='宫墙')||catalog.find(t=>t.open&&t.shell==='校门');
 if(wall)assert(assessSite(one,[{n:1,s:{template:wall.key,items:{}}}]).gaps.some(t=>t.type==='不可通行'));
 console.log('PASS · 证据与推断、跨集角色、无模型搭景、定版续拍、旧场隔离、坏档拒绝')
}
async function ui(web=false){
 let server,tmp;
 const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.setDefaultTimeout(12000);
 const click=s=>page.locator(s).first().click();
 async function load(obj){
  await page.setInputFiles('#load',{name:'space.bailang.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
  await click('#accept');await page.waitForSelector('#drama',{state:'hidden'})
 }
 async function copy(){
  const download=page.waitForEvent('download');
  await click('#project');await click('#downloadCopy');
  const p=decode(fs.readFileSync(await (await download).path(),'utf8'));await click('#closeDrama');return p
 }
 const image=async id=>{if(process.argv.includes('--shots'))await page.screenshot({path:'../outputs/地点方案-'+id+'.png'})};
 const change=async (name,value)=>{
  const el=page.getByLabel(name,{exact:true});await el.fill(String(value));await el.press('Tab')
 };
 try{
  if(web){
   tmp=fs.mkdtempSync(join(tmpdir(),'bailang-space-'));
   server=spawn(process.execPath,['--no-warnings','server.mjs'],{cwd:new URL('../本地双端/',import.meta.url),
    windowsHide:true,env:{...process.env,BAILANG_DATA:tmp,WEB_PORT:'3376',API_PORT:'3377'}});
   await new Promise((resolve,reject)=>{
    server.stdout.on('data',b=>{if(String(b).includes(':3376'))resolve()});
    server.once('exit',()=>reject(Error('隔离服务未启动')));server.once('error',reject)
   });
   await page.goto('http://127.0.0.1:3376/导演片场/百浪 · 导演片场.html#studio');
   await click('button[type=button]');await page.fill('#account','隔离检查');await page.fill('#pass',crypto.randomUUID());
   await click('button[type=submit]');await page.waitForSelector('#openSpace');
   await click('[data-page=studio]')
  }else await page.goto(new URL('百浪 · 导演片场.html',import.meta.url).href+'#studio');
  await load(blank(''));await click('[data-page=script]');await click('#write');await page.fill('#source',text);
  await click('#designNeeds');await page.waitForSelector('#needs[open]');
  await image('全剧');
  for(const [width,height] of [[1024,700],[1366,768],[1440,900]]){
   await page.setViewportSize({width,height});
   assert(await page.evaluate(()=>{
    const d=document.querySelector('#needs'),b=document.querySelector('#needSave').getBoundingClientRect();
    return d.scrollWidth<=d.clientWidth+1&&document.elementFromPoint(b.x+8,b.y+8)?.id==='needSave'
   }))
  }
  await click('[data-page-key=people]');await change('小芹 身高 cm',156);
  await click('#needCancel');await click('#designNeeds');await click('[data-page-key=people]');
  assert.equal(await page.getByLabel('小芹 身高 cm',{exact:true}).inputValue(),'131');
  await change('小芹 身高 cm',142);assert.match(await page.innerText('#needImpact'),/1、2、3/);
  assert.match(await page.innerText('#needEdit'),/体宽约 45 cm/);
  await image('人物');
  if(process.argv.includes('--floor')){
   await click('#planFloor');await click('#floorAdd');
   await page.fill('#floorProps [data-field=name]','过渡小厅');
   await page.press('#floorProps [data-field=name]','Tab');
   await click('#floorBack');
   await click('#planFloor');assert(!/过渡小厅/.test(await page.innerText('#floorNodes')));
   await click('#floorAdd');
   await page.fill('#floorProps [data-field=name]','柜台');
   await page.press('#floorProps [data-field=name]','Tab');
   await page.selectOption('#floorProps [data-field=direction]','closed');
   assert(await page.isDisabled('#floorWalk'));
   await click('#floorUndo');assert(!await page.isDisabled('#floorWalk'));
   await page.selectOption('#floorLeg','0');
   assert.match(await page.innerText('#floorTest p'),/待指定区域/);
   await click('#floorNodes button:has-text("柜台")');
   await click('#floorWalk');await image('平面试走');
   await click('#floorApply');await page.waitForSelector('#floorMap',{state:'hidden'});
   assert.match(await page.innerText('#planFloor'),/平面图/);
  }
  if(web)await click('#needBuild');
  else{await click('#needSave');await click('#buildSpaces')}
  await page.waitForSelector('#spaces canvas:visible');await image('搭景');
  if(web)assert.match(await page.innerText('#spaceSettings'),/模型清单不可用/);
  await click('#needReview');await page.selectOption('#needs [data-key=door]','left');
  await click('#needSave');await page.waitForSelector('#spaces canvas:visible');
  assert.equal(await page.inputValue('#spaceSettings [data-option=door]'),'left');
  for(const box of await page.locator('#spaceList input').all())if(!await box.isChecked())await box.check();
  await click('#spaceApply');await page.waitForSelector('#spaces',{state:'hidden'});
  const p=await copy();assert.equal(stage(p,0).shell.door,'left');
  if(process.argv.includes('--floor'))assert(p.registry.find(r=>r.floor)?.floor.nodes.some(n=>n.name==='柜台'));
  assert.equal(Math.round(stature(occupant(stage(p,1),'小芹'))*100),142);
  if(web){
   await click('#openSpace');await page.waitForSelector('#serviceState:text("等待模型库发布")');
   await click('#syncSpace');await page.waitForSelector('#spaceRows article');
   await page.reload();await click('#openSpace');page.once('dialog',d=>d.accept());
   await click('#spaceRows article button');await page.waitForSelector('#spaceRows',{state:'hidden'})
  }else await load(p);
  await click('[data-page=script]');await click('#designNeeds');await click('[data-page-key=people]');
  assert.equal(await page.getByLabel('小芹 身高 cm',{exact:true}).inputValue(),'142');
  await change('小芹 身高 cm',148);await click('#needSave');
  await click('[data-page=studio]');const saved=await copy();
  assert.equal(saved.registry.find(r=>r.name==='小芹').design.height,148);
  if(process.argv.includes('--floor'))assert.deepEqual(saved.registry.find(r=>r.floor).floor,p.registry.find(r=>r.floor).floor);
  assert.deepEqual(stage(saved,0).items,stage(p,0).items);assert.deepEqual(stage(saved,0).shots,stage(p,0).shots);
  assert.deepEqual(errors,[]);console.log('PASS · UI 编辑 / 取消 / 采用 / 导出 / 重开 / 原场保护')
 }catch(e){
  console.error((await page.locator('body').innerText()).slice(-620));await image('排查');throw e
 }finally{
  await browser.close();
  if(server&&server.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
  if(tmp)fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3})
 }
}
if(!process.argv.includes('--ui'))data();
if(!process.argv.includes('--data'))await ui(process.argv.includes('--web'));
