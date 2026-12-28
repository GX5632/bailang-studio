import {strict as assert} from 'node:assert';
import {createProject,createScene,decode} from './project.js';
import {prepareScript,spaceNeeds} from './space-needs.js';
import {assessSite} from './space-gaps.js';
import {suggestedGroup,proposeFloor,storeFloor,layoutFloor,traceFloor,itinerary,requiredLegs,floorOf} from './floor-plan.js';

const script='第1场 方家玄关 内 日\n人物：江禾\n△ 江禾穿过客厅走到卧室。\n第2场 方家卧室 内 夜\n人物：江禾\n△ 江禾从卧室退到走廊。\n第3场 何家卧室 内 夜\n人物：江禾\n△ 江禾站定。\n第4场 江北图书馆正门 外 日\n△ 读者排队。\n第5场 江北图书馆大厅 内 日\n△ 读者走到大厅。\n第6场 西街 外 黄昏\n△ 行人从街道走到巷口。';
const base=createProject('室内外动线');base.scenes=[createScene(6)];
base.story={source:script,parts:[],parsed:''};
const project=prepareScript(base),scenes=JSON.stringify(project.scenes);
const {places}=spaceNeeds(project),[entry,bed,other,outside,inside,street]=places.values();
const make=s=>proposeFloor(places,suggestedGroup(project,places,s));
const draft=make(entry);
assert.deepEqual(draft.members,[entry.id,bed.id]);
assert(!draft.members.includes(other.id));
const check=raw=>decode(JSON.stringify(raw));
const node=(graph,name)=>graph.nodes.find(n=>n.name===name);
const traversable=f=>{
 const plan=layoutFloor(f,.72);
 assert.deepEqual(plan.problems,[]);
 for(const a of plan.cells)for(const b of plan.cells)if(a!==b)
  assert(Math.abs(a.x-b.x)>=(a.w+b.w)/2-.001||Math.abs(a.z-b.z)>=(a.d+b.d)/2-.001,'overlap');
 for(const e of plan.edges){
  for(const n of plan.cells.filter(c=>[e.a,e.b].includes(c.id))){
   const delta=e.horizontal?Math.abs(e.z-n.z)-n.d/2:Math.abs(e.x-n.x)-n.w/2;
   const inside=e.horizontal?Math.abs(e.x-n.x)+e.width/2<=n.w/2:Math.abs(e.z-n.z)+e.width/2<=n.d/2;
   assert(Math.abs(delta)<.002&&inside,'door must fit both walls')
  }
 }
 return plan
};
let layout=traversable(draft);
const a=node(draft,'玄关').id,b=node(draft,'卧室').id;
const forward=traceFloor(layout,a,b),back=traceFloor(layout,b,a);
assert.equal(forward.distance,back.distance);
assert.deepEqual(forward.doors.map(d=>d.id),back.doors.reverse().map(d=>d.id));
const leg=requiredLegs(draft,places)[0];assert(itinerary(layout,leg.ids));
assert.equal(itinerary(layout,[a,undefined,b]),null);
const room=node(draft,'卧室');
room.direction='in';layout=layoutFloor(draft);
assert(traceFloor(layout,a,b));assert.equal(traceFloor(layout,b,a),null);
room.direction='both';room.opening=.54;
assert(!traceFloor(layoutFloor(draft,.65),a,b));assert(traceFloor(layoutFloor(draft,.5),a,b));
room.opening=5;assert(layoutFloor(draft).problems.some(t=>t.includes('超出')));
room.opening=1.2;room.position=25;room.depth=6.65;
traversable(draft);storeFloor(project,draft);
assert.equal(JSON.stringify(project.scenes),scenes);
const reopened=check(project),shared=floorOf(reopened,bed.id);
assert.equal(shared,floorOf(reopened,entry.id));assert.deepEqual(shared,draft);
assert(!floorOf(reopened,other.id));
const family=spaceNeeds(reopened).places.get(entry.id);
const walker=family.actors.get('江禾');
const scriptRoute=family.scenes[0].routes=[{who:[walker.name],nodes:['玄关','卧室']}];
family.width=.78;
node(family.floor,'卧室').opening=.6;
walker.bodyWidth=.46;
const blocked=()=>assessSite(family).gaps.some(g=>g.type==='不可通行');
assert(!blocked(),'a narrow actor can pass even if a larger one cannot');
walker.bodyWidth=.47;assert(blocked());
walker.bodyWidth=.46;scriptRoute[0].who=[];assert(blocked());
assert(assessSite(family).gaps.some(g=>g.type==='待搭建'));
const bad=structuredClone(reopened);
node(floorOf(bad,entry.id),'卧室').parent='missing';
assert.throws(()=>check(bad),/平面图/);
const duplicated=structuredClone(reopened);duplicated.registry.find(t=>t.uid===bed.id).floor=shared;
assert.throws(()=>check(duplicated),/平面图/);
const publicSite=make(outside);assert.deepEqual(publicSite.members,[outside.id,inside.id]);
const pub=traversable(publicSite);
assert(traceFloor(pub,node(publicSite,'街道').id,node(publicSite,'大厅').id).doors.length>=3);
const town=make(street);assert.equal(town.members.length,1);
assert(traceFloor(traversable(town),node(town,'街道').id,node(town,'巷口').id));
console.log('PASS · 住宅与公共场馆分组、街区分岔、边界净宽、单向、反向同门、无重叠、原场隔离与读档校验')

if(process.argv.includes('--shots')||process.argv.includes('--ui')){
 const {chromium}=await import('playwright-core');
 const fs=await import('node:fs');
 const {fileURLToPath}=await import('node:url');
 const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
 page.setDefaultTimeout(9000);
 page.on('pageerror',e=>errors.push(e.message));
 const click=s=>page.locator(s).first().click();
 const open=async name=>{
  await page.locator('#needs nav [data-place]').filter({hasText:name}).click();
  await click('#planFloor');await page.waitForSelector('#floorTest p')
 };
 const image=async name=>{
  if(!process.argv.includes('--shots'))return;
  const dir=new URL('../outputs/',import.meta.url);fs.mkdirSync(dir,{recursive:true});
  await page.screenshot({path:fileURLToPath(new URL('地点方案-'+name+'.png',dir))})
 };
 try{
  await page.goto(new URL('百浪 · 导演片场.html',import.meta.url).href+'#studio');
  await page.setInputFiles('#load',{name:'floor.bailang.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await click('#accept');await page.waitForSelector('#drama',{state:'hidden'});
  await click('[data-page=script]');await click('#designNeeds');
  await open(bed.title);
  assert.match(await page.innerText('#floorTest p'),/玄关.*客厅.*走廊.*卧室/);
  await page.selectOption('#floorActor',{label:'江禾'});
  await click('#floorWalk');await image('住宅平面');
  await click('#floorSwap');assert.match(await page.innerText('#floorTest p'),/卧室.*走廊.*客厅.*玄关/);
  await click('#floorBack');await open(outside.title);
  await page.selectOption('#floorTo',{label:'大厅'});
  assert.match(await page.innerText('#floorTest p'),/街道.*入口前场.*入口内侧.*大厅/);
  await click('#floorWalk');await image('公共入口');
  await page.fill('#floorProps [data-field=opening]','3.45');
  await page.press('#floorProps [data-field=opening]','Enter');
  await page.selectOption('#floorProps [data-field=direction]','in');
  await click('#floorSwap');assert(await page.isDisabled('#floorWalk'));
  await click('#floorApply');assert.match(await page.innerText('#needImpact'),/4、5/);
  await click('#needSave');await click('[data-page=studio]');
  const download=page.waitForEvent('download');
  await click('#project');await click('#downloadCopy');
  const saved=decode(fs.readFileSync(await (await download).path(),'utf8'));
  assert.deepEqual(floorOf(saved,bed.id),draft);
  assert(!floorOf(saved,other.id));
  const facade=floorOf(saved,inside.id);
  assert.equal(facade,floorOf(saved,outside.id));
  assert.equal(node(facade,'入口前场').opening,3.45);assert.equal(node(facade,'入口前场').direction,'in');
  assert.deepEqual(errors,[]);
  console.log('PASS · 住宅反走 / 公共入口进出 / 影响场次 / 两份平面保存与隔离')
 }finally{await browser.close()}
}
