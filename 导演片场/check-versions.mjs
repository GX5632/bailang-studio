import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {stageIO} from './check-stage-io.mjs';
import {generate,libraryRows,update} from './check-reflow.mjs';
import {decode} from './project.js';
import {identify,uuid} from './cuts.js';
import {matchParts} from './part-match.js';
import {breakdown} from './script-data.js';
import {actor} from './space-record.js';
import {outputSource,saveOutput,outputIssues} from './output-source.js';
import {reviewStamp,reviewVersion,commitVersions,restoreVersions,draftVersion,existingVersion} from './set-revision.js';

const file=p=>new URL(p,import.meta.url);
const clone=structuredClone;
const reload=p=>decode(JSON.stringify(p));
const text='第1集 开场\n1-1 排练仓 内 日\n人物：肖青、方圆\n△ 肖青从门口走到窗边。\n方圆：开始吧。\n\n第2集 再访\n2-1 排练仓 内 夜\n人物：肖青\n△ 肖青抬起头。\n\n第3集 重逢\n3-1 排练仓 内 晨\n人物：肖青、方圆\n△ 肖青从门口走到窗边。\n方圆：等一下。';
const edited=text.replace('3-1 排练仓','3-1 排练仓 内 晨\n人物：方圆\n△ 方圆蹲下系好鞋带。\n\n3-2 排练仓').replace('等一下。','请再等一下。');
const stage=(p,i)=>p.scenes.find(s=>s.uid===p.story.parts.at(i).link);
const person=(s,name)=>Object.values(s.items).find(o=>actor(o)&&!o.hide&&o.name===name);
const shot=(p,s,i=0,type='分镜')=>outputSource(p,type,[s],s.shots[i].uid,'original',960,540);
const flip=s=>s.shell.door==='left'?'right':'left';
function fixture(rows){
 const p=generate(text,rows),s=stage(p,-1),first=stage(p,0);
 const held=person(s,'方圆');
 held.keys=[0,1].map(time=>({time,x:held.x,y:0,z:held.z,yaw:held.yaw}));
 s.shots[0].mm=67;s.shots[0].note='手调焦距';s.sun=41;s.ambient=28;
 first.shots[0].mm=69;
 const site=p.registry.find(v=>v.uid===first.site);
 const version={uid:uuid(),path:'04_资产/场景/留存.png',title:'留存',stage:first.uid,shot:first.shots[0].uid};
 site.versions.push(version);site.selected=version.uid;
 saveOutput(p,shot(p,first,0,'空镜'),version.path,version.uid);
 saveOutput(p,shot(p,s),'本场.png');
 saveOutput(p,outputSource(p,'预演',[first,stage(p,1),s],'','original',960,540,24,'linked'),'原剪辑.mp4');
 return reload(p)
}
function verify(p,old){
 const next=stage(p,-1),before=stage(old,-1);
 assert.equal(p.version,15);assert.equal(p.sets.length,2);
 assert.equal(p.sets[1].parent,p.sets[0].uid);
 assert.equal(next.setVersion,p.sets[1].uid);
 assert.equal(next.shell.door,flip(before));
 assert.deepEqual(next.shots[0],before.shots[0]);
 assert.deepEqual(person(next,'方圆'),person(before,'方圆'));
 assert.notDeepEqual(person(next,'肖青').keys,person(before,'肖青').keys);
 assert.deepEqual([next.sun,next.ambient,next.lightDir],[before.sun,before.ambient,before.lightDir]);
 assert.deepEqual(p.scenes.filter(s=>s.uid!==next.uid),old.scenes.filter(s=>s.uid!==next.uid));
 assert.deepEqual(p.registry.find(v=>v.uid===before.site),old.registry.find(v=>v.uid===before.site));
 assert.deepEqual(outputIssues(p,p.prints[0]),[]);
 assert(outputIssues(p,p.prints[1]).includes('空间'));
 assert(outputIssues(p,p.prints[2]).includes('空间'));
 assert.deepEqual(p.prints,old.prints)
}
export function versionData(){
 const rows=libraryRows(),p=fixture(rows),part=p.story.parts.at(-1),s=stage(p,-1);
 const shot1=shot(p,s);
 const clean=shot(p,s,0,'空镜');
 const other=clone(p);stage(other,-1).shots[0].mm++;
 assert.deepEqual(outputIssues(other,shot1),['机位']);
 if(s.shots.length>1)assert.deepEqual(outputIssues(other,shot(p,s,1)),[]);
 const light=clone(p);stage(light,-1).sun++;
 assert.deepEqual(outputIssues(light,clean),['灯光']);
 const trim=clone(p);stage(trim,-1).shots[0].inSec=.2;
 assert.deepEqual(outputIssues(trim,clean),[]);
 assert(outputIssues(trim,shot1).includes('剪辑 / 时刻'));
 const manual=clone(p);person(stage(manual,-1),'方圆').keys[0].yaw=27;
 assert.deepEqual(outputIssues(manual,clean),[]);
 assert.deepEqual(outputIssues(manual,shot1),['表演']);
 const renamed=clone(p);stage(renamed,-1).name='新名称';assert.deepEqual(outputIssues(renamed,shot1),[]);
 const revised=clone(p);revised.story.parts[0].people.push('已校对的群演');
 revised.story.parts[0].edited=['people'];revised.story.parts[0].place='分区后的排练仓';identify(revised);
 const same=clone(revised.story.parts[0]);update(revised,edited);
 assert.deepEqual(revised.story.parts[0],same);
 const changed=update(clone(p),edited);
 assert.equal(changed.story.parts[2].link,'');assert.equal(changed.story.parts[3].uid,part.uid);
 assert.deepEqual(stage(changed,0),stage(p,0));assert.deepEqual(stage(changed,-1),s);
 const withGap=update(clone(p),edited.replace(/第2集[\s\S]*?第3集/,'第3集'));
 assert.equal(withGap.story.parts.at(-1).link,s.uid);
 const repeated=text.replace('3-1 排练仓','3-1 排练仓 内 晨\n人物：肖青、方圆\n△ 肖青从门口走到窗边。\n方圆：等一下。\n\n3-2 排练仓');
 const pairs=matchParts({parts:breakdown(repeated),parsed:repeated},p.story);
 assert(![...pairs.values()].includes(part),'ambiguous duplicates must not inherit by index');
 const token=reviewStamp(p),draft=draftVersion(p,s);draft.version.shell.door=flip(s);
 const review=q=>reviewVersion(p,q,draft,rows);
 const r=review(part),second=review(p.story.parts[1]);
 assert.equal(reviewStamp(p),token);assert.deepEqual(r.blocked,[]);assert.deepEqual(second.blocked,[]);
 assert(r.routes.some(t=>t.changed),JSON.stringify([r.routes,r.notes]));
 const next=reload(commitVersions(p,draft,[r],token));verify(next,p);
 assert.deepEqual(restoreVersions(next,reviewStamp(next)).scenes,p.scenes);
 const batch=reload(commitVersions(p,draft,[second,r],token));assert.deepEqual(stage(batch,0),stage(p,0));
 assert.equal(stage(batch,1).setVersion,draft.version.uid);
 assert.deepEqual(restoreVersions(batch,reviewStamp(batch)).scenes,p.scenes);
 const stale=clone(next);stage(stale,-1).ambient++;
 assert.throws(()=>restoreVersions(stale,reviewStamp(stale)),/已修改/);
 const fork=existingVersion(next,draft.version.uid);
 const sibling=reviewVersion(next,next.story.parts[1],fork,rows);
 assert.deepEqual(sibling.blocked,[]);assert.equal(sibling.next.shell.door,flip(s));
 const conflict=clone(next);stage(conflict,1).shell.door='';
 assert(reviewVersion(conflict,conflict.story.parts[1],existingVersion(conflict,draft.version.uid),rows).blocked.length);
 for(const damage of [q=>q.sets[1].parent='bad',q=>q.prints[0].refs[0].lens='bad',q=>q.setUndo.entries[0].before.shots[0].mm=-1,q=>q.setUndo.entries[0].after='bad']){
  const q=clone(next);damage(q);assert.throws(()=>reload(q))
 }
 const old=clone(p);delete old.prints;old.version=14;assert.equal(reload(old).version,14);
 s.ambient++;assert.throws(()=>commitVersions(p,draft,[r],token),/变化/);
 // Furniture uses published origins rather than per-scene IDs or display names.
 const rooms=generate('第1集\n1-1 邻里餐厅 内 日\n人物：小宁\n△ 小宁坐在餐桌旁。\n第3集\n3-1 邻里餐厅 内 夜\n人物：小宁\n△ 小宁望着餐桌。',rows);
 const a=stage(rooms,-1),b=stage(rooms,0),layout=draftVersion(rooms,a);
 const furniture=Object.values(layout.version.items).find(o=>o.asset);
 assert(furniture);const id=Object.keys(b.items).find(k=>b.items[k].origin===furniture.origin);
 assert(id);const untouched=b.items[id].x;furniture.x+=.03;
 const room=reviewVersion(rooms,rooms.story.parts[0],layout,rows);
 assert.equal(room.next.items[id].x,furniture.x);assert.equal(b.items[id].x,untouched);
 assert.throws(()=>reviewVersion(rooms,rooms.story.parts[0],layout,[]),/缺少原版模型/);
 const source=Object.values(a.items).find(o=>o.origin===furniture.origin);source.x+=.03;
 const priorMove=reviewVersion(rooms,rooms.story.parts[0],draftVersion(rooms,a),rows);
 assert.equal(priorMove.next.items[id].x,source.x,'first revision must include prior source dressing edits');
 b.items[id].x-=.1;
 assert(reviewVersion(rooms,rooms.story.parts[0],layout,rows).blocked.some(t=>t.includes('本场与新版')));
 console.log('PASS cross-episode revision, selective merge, stale guard, same-name insertion, collision of edits, traces, protected camera/light/motion, reopening and rollback')
}
export async function versionCase(page,web=false){
 const {open,snapshot,saveReopen}=stageIO(page,web),errors=[];
 const click=sel=>page.locator(sel).first().click();
 page.on('pageerror',e=>errors.push(e.message));
 await open(fixture(libraryRows()));const before=await snapshot();
 await click('[data-page=script]');await click('#write');await page.fill('#source',edited);await click('#parseScript');
 await click('[data-part="3"]');await click('#editStage');
 const editedProject=await snapshot();
 assert.equal(editedProject.story.parts[2].link,'');assert.equal(editedProject.story.parts[3].link,stage(before,-1).uid);
 const panel=async()=>{
  await click('[data-page=script]');await click('[data-part="3"]');await click('#reviseSite')
 };
 const ready=async()=>{
  await page.waitForFunction(()=>!document.querySelector('#revStatus')?.textContent.includes('正在核对'));
  assert.equal(await page.isEnabled('[data-use="2"]'),true,await page.innerText('#versionReview'))
 };
 await panel();await ready();
 assert.equal(await page.isEnabled('#revUse'),false);
 await page.selectOption('#revDoor',flip(stage(before,-1)));await ready();
 await click('[data-use="2"]');await click('[data-preview="0"]');await ready();
 assert.equal(await page.isChecked('[data-use="0"]'),false);
 await click('#versionReview [data-exit]');await click('#editStage');
 assert.deepEqual((await snapshot()).scenes,editedProject.scenes);
 await panel();await page.selectOption('#revDoor',flip(stage(before,-1)));await ready();
 await click('[data-use="2"]');await click('#revCamera');await click('#revPlay');
 await page.waitForFunction(()=>+document.querySelector('#revTime').value>0);
 await click('#revCuts [data-check-shot="1"]');
 if(process.argv.includes('--shot')&&!web)await page.locator('#versionReview').screenshot({path:fileURLToPath(file('../outputs/跨集机位对照.png'))});
 await click('#revIso');
 assert.match(await page.innerText('#revisionReport'),/重排动线/);
 assert.match(await page.innerText('#revisionReport'),/待核对/);
 if(process.argv.includes('--shot')&&!web)await page.locator('#versionReview').screenshot({path:fileURLToPath(file('../outputs/跨集改戏.png'))});
 await click('#revUse');await page.waitForSelector('#versionReview',{state:'hidden'});
 await click('#editStage');const after=await saveReopen(await snapshot());verify(after,editedProject);
 await panel();page.once('dialog',d=>d.accept());await click('#restoreSets');await page.waitForSelector('#versionReview',{state:'hidden'});
 await click('#editStage');const restored=await snapshot();assert.deepEqual(restored.scenes,editedProject.scenes);
 assert.deepEqual(restored.sets,after.sets);assert(!restored.setUndo);
 await click('[data-page=boards]');const download=page.waitForEvent('download');await click('#boardPng');
 const name=(await download).suggestedFilename();
 await click('[data-page=studio]');const saved=await snapshot();
 assert.equal(saved.prints.at(-1).name,name);assert.equal(saved.prints.at(-1).type,'分镜');
 assert.deepEqual(outputIssues(saved,saved.prints.at(-1)),[]);
 assert.deepEqual(errors,[]);
 console.log('PASS',web?'web':'file','script revision, compare and play, cancel, choose, persist, restore prior batch')
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(!process.argv.includes('--ui'))versionData();
 if(!process.argv.includes('--data')){
  const browser=await chromium.launch({channel:process.env.BAILANG_BROWSER||'msedge',args:['--enable-unsafe-swiftshader']});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(18000);
   await page.goto(file('百浪 · 导演片场.html').href+'#studio');
   await versionCase(page)
  }finally{await browser.close()}
 }
}
