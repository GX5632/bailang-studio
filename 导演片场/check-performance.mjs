// No network. Exercise validated director beats on a separate location and cast.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createProject,decode} from './project.js';
import {identify} from './cuts.js';
import {planScript,library} from './space-intent.js';
import {generateSite,acceptSpaces} from './script-space.js';
import {applyAdvice} from './space-advice.js';
import {sample} from './motion.js';

const manifest=JSON.parse(fs.readFileSync(new URL('../本地双端/data/objects/models/releases/'+library.release+'/manifest.json',import.meta.url)));
const rows=manifest.assets.filter(a=>!a.testOnly).map(a=>({...a,ref:{release:library.release,id:a.id,rev:a.rev,sha:a.sha256}}));
const source='第1场 展厅 内 日\n人物：小安、阿程\n道具：邀请函\n△ 小安等待。\n△ 阿程推门走进来。\n△ 小安抬手指向阿程。\n△ 小安走到窗边。\n△ 阿程看向邀请函。';
const p=createProject('展厅短场');p.story={source,parsed:'',parts:[],brief:{ratio:'16:9'}};identify(p);
const plan=planScript(p,rows),site=plan.sites[0],scene=site.scenes[0],part=scene.p;
const entrance=scene.lines.find(l=>l.text.includes('推门')).line;
part.drafts=['空间','阿程','小安','小安','邀请函'].map((target,i)=>{
 const line=part.lineIds[entrance-2+i];
 return {uid:crypto.randomUUID(),name:'镜'+(i+1),sec:8,target,beatId:line,refs:[line],beat:part.lines[entrance-2+i],mm:40,framing:i===4?'特写':'中景',intention:'固定',description:'分镜动作'}
});
const group=library.groups.find(g=>g.id==='cluster_dining_set');
const suggestion={groups:[{id:group.id,variant:group.variants[0].v,zone:'center',yaw:0}],
 scenes:[{scene:1,needs:[],cues:[{actor:'阿程',line:entrance,entry:true,target:''}],
  doubles:[{name:'邀请函',id:'builtin_letter'},{name:'无关物品',id:'builtin_report'}],
  beats:[{shot:3,actor:'小安',action:'hand',to:'阿程'},{shot:4,actor:'小安',action:'walk',to:'window'},{shot:6,actor:'场外人',action:'walk',to:'door'}]}]};
const before=JSON.stringify(part);
Object.assign(site,applyAdvice(JSON.stringify(suggestion),site,plan.byId));
site.template=false;site.result=generateSite(plan,site);
const result=acceptSpaces(plan).project,open=decode(JSON.stringify(result)),s=open.scenes[open.active];
const find=name=>Object.values(s.items).find(o=>!o.hide&&o.name===name);
assert.equal(JSON.stringify(part),before);assert.equal(s.shots.length,5);
assert.equal(find('邀请函').kind,'letter');assert.match(s.shots[4].note,/替身/);
assert.ok(!find('场外人')&&!find('无关物品'));
assert.equal(sample(find('小安'),5).arm,0);assert.ok(find('小安').keys.some(k=>k.action==='hand'&&k.time>=16&&k.time<24));
assert.ok(find('阿程').keys.find(k=>k.action==='walk').time>=8);
assert.ok(find('小安').keys.some(k=>k.action==='walk'&&k.time>=24&&k.time<32));
assert.ok(s.shots[3].frames?.length>=2);
assert.deepEqual(s.shots.map(c=>c.uid),part.drafts.map(c=>c.uid));
console.log('PASS director beats, entrance, hand, path, camera, stand-in, validation and reload');
