import {physicalLine,absent,allowed,propEvidence} from './shot-intent.js';
import {castDesign} from './cast-design.js';
import {readObservations} from './design-record.js';
import {breakdown,isSceneHeading,dialogue} from './script-data.js';
import {identify} from './cuts.js';
import {floorOf} from './floor-plan.js';

export function prepareScript(original){
 const project=structuredClone(original),story=project.story;
 if(!story?.source?.trim())throw Error('请先输入剧本，建议每场以场号、地点和时段开头');
 if(!story.parts?.length){
  story.parts=breakdown(story.source);story.parsed=story.source
 }else if(story.parsed!==story.source)throw Error('原稿已修改，请先重新分场并核对旧片场');
 identify(project);
 return project
}
const unique=values=>[...new Set(values.filter(Boolean))];
const splitAreas=s=>unique(s.split(/[、，,；;→↔]/).map(v=>v.trim()));
const outdoors=/户外|街道|街头|巷口|街口|路口|露天|山路|海边|岸边|广场|停车场|操场|公园|院子|楼外|校门|大门外|门外|门前|天台|码头/;
const indoors=/室|厅|房|楼道|走廊|酒吧|店内|咖啡馆|玄关|车内|浴间|屋内|大厅|公寓|家中|宿舍/;
const entrance=/门口|门外|大门|出入口|入口|出口|闸口|正门|南门|北门|校门|进门|出门|穿门|门洞|入户/;
const profiles=[
 [/学校|校门|小学|中学|高中|初中|大学|学院|幼儿园|校园/,'校园','校内道路','校外集散区'],
 [/车站|客运|地铁|机场|码头|航站/,'交通枢纽','候乘区','站前集散区'],
 [/厂区|工厂|仓库|物流|货场|车间/,'生产与仓储','装卸区','进出通道'],
 [/医院|急诊|病房|诊室|手术室|诊所/,'医疗','诊疗区','等候区'],
 [/剧院|影院|礼堂|展馆|场馆|体育馆/,'公共场馆','观众区','集散区'],
 [/住宅|家中|公寓|卧室|起居|客厅|浴室|卫生间|出租屋|玄关/,'居住','室内','入户通道'],
 [/园区|办公楼|写字楼|公司|办公室|会议室/,'办公','办公区','公共通道']
];
const markers={
 period:/民国(?:初年|末年)?|现代|当代|古代|未来|近代|明朝|清朝|唐朝|上世纪[五六七八九]十年代|(?:19|20)\d\d年(?:代)?/,
 region:/县城|县郊|乡镇|山村|山城|农村|乡村|市郊|市中心|沿海|江南|西北|东北|北方|南方|北京|上海|广州|深圳|香港|重庆|成都|杭州|武汉|南京/,
 condition:/狭小|狭窄|宽敞|开阔|破败|破旧|老旧|简陋|豪华|新建|高档|普通|大型|中型|小型|小户型|高层|低矮|老式|\d+\s*(?:平方米|平米|层|亩)/,
 traffic:/人山人海|人来人往|熙熙攘攘|空无一人|人潮|人流|拥挤|挤满|排队|成群|三三两两|人群|车流|[几十百千\d]+[多余]?人/
};
const areaPattern=/校内道路|人行道|车行道|车道|路口|岔路|巷口|小巷|巷子|街道|大街|马路|天桥|站台|站厅|广场|操场|院落|院子|院内|院外|前院|后院|门厅|玄关|阳台|门廊|客厅|起居室|厨房|餐厅|卧室|卫生间|浴室|书房|教室|病房|候诊区|大厅|仓库|办公室|值班室|楼梯口|楼梯间|楼梯|楼道|过道|走廊|通道|电梯口|电梯间|电梯|窗边|窗前|门外|门内|门口|正门|侧门|前门|后门|大门|校门|出入口|入口|出口|柜台|前台|吧台|收银台|站前|路边/g;
const moving=/(?:走|跑|冲|退|赶|跨|钻|推|跳|爬|奔|拐|闯|搬|带|移|驶)(?:向|入|出|进|到|过|近|回|上|下)|进入|离开|来到|抵达|穿过|经过|沿着|转入|穿行|通往|通向|绕过|通过|从.+到|进门|出门/;
const looking=/望向|看向|看见|注视|盯着|凝视|对视|目光|透过|瞥见|看着|看清/;
const change=/打开|关上|关闭|锁上|推开|拉开|落锁|破碎|停电|熄灭|亮起|下雨|大雨|暴雨|积水|淋湿|下雪/;
function record(p,n,project,cast){
 const heading={n,text:p.head,at:'场头'};
 const visible=p.people.filter(name=>allowed(p,name)&&cast.has(name));
 const lines=p.lines.flatMap((text,i)=>{
  if(!physicalLine(text)||isSceneHeading(text))return [];
  return text.replace(/“[^”]*”|「[^」]*」|"[^"]*"/g,'').split(/[。；！？;!?]/).flatMap(part=>{
   const t=part.replace(/^[△▲\s]+/,'').trim();
   if(!t)return [];
   const active=t.split(/[，,]/).filter(c=>!absent.test(c)||/^(?:没有窗户?|空无一人)$/.test(c.trim())).join('，');
   return active?[{n,text:active,raw:text,at:'正文 '+(i+1),line:i+1,ref:p.lineIds?.[i]}]:[]
  })
 });
 const areas=[],routes=[],sights=[],changes=[],suggestions=[];
 const stage=project.scenes.find(s=>p.link&&s.uid===p.link);
 const shots=stage?.shots||p.drafts||[];
 const props=p.props.flatMap(name=>{
  if(!allowed(p,name))return [];
  const proof=propEvidence(p,name)[0],shot=shots.findIndex(c=>c.target===name);
  const mentioned=p.lines.some(t=>t.includes(name)&&(dialogue(t)||physicalLine(t)&&t!==p.head));
  if(!proof&&mentioned&&shot<0)return [];
  return [{name,shot:shot+1,source:proof?{n,at:'正文 '+proof.line,text:proof.text}:shot>=0?{n,at:'分镜 '+(shot+1),text:name}:{n,at:'道具表',text:name}}]
 });
 for(const l of lines){
  const stops=[...l.text.matchAll(areaPattern)].map(m=>({v:m[0],index:m.index}));
  for(const {v} of stops)areas.push({v,source:l});
  if(moving.test(l.text)){
   const who=visible.filter(name=>l.text.slice(0,l.text.search(moving)).includes(name));
   const nodes=stops.map(s=>s.v);
   // Uncatalogued landmarks still have a usable route in explicit 从…到… phrases.
   const leg=l.text.match(/从([^，,。]{1,15}?)(?:(?:，|,)?(?:穿过|经过|途经)([^，,。]{1,15}?))?(?:，|,)?(?:走|跑|冲|赶|移|驶|退|跳|搬|奔)?(?:到达|到|进入|抵达)([^，,。]{1,15})/);
   if(leg&&nodes.length<2)nodes.splice(0,nodes.length,...leg.slice(1).filter(Boolean));
   if(!nodes.length){
    const end=l.text.match(/(?:走向|来到|跑向|跑到|走到|进入|靠近|移到|赶到|转入|退到|奔向)([^，,。]{1,16})/);
    if(end)nodes.push(end[1])
   }
   if(nodes.length===1&&/离开|走出|冲出|跑出|^从/.test(l.text))nodes.push('终点待定');
   else if(nodes.length===1)nodes.unshift('起点待定');
   routes.push({who,nodes,text:l.text,source:l})
  }
  if(looking.test(l.text))sights.push({text:l.text,source:l});
  if(change.test(l.text))changes.push({text:l.text,source:l})
 }
 for(const r of readObservations(p.info?.spatial,p.lines)){
  const t=p.lines[r.line-1];
  if(!physicalLine(t)||absent.test(t)||!isSceneHeading(t)&&!lines.some(l=>l.line===r.line&&l.text.includes(r.quote)))continue;
  const source={n,text:r.quote,at:'模型解读 · 正文 '+r.line,line:r.line};
  if(r.field==='route'||r.field==='sight'){
   const list=r.field==='route'?routes:sights;
   if(!list.some(a=>a.source.line===r.line))list.push({text:r.value,source,model:true,nodes:[],who:[]})
  }else suggestions.push({...r,source})
 }
 return {n,p,heading,lines,stage,visible,props,areas,routes,sights,changes,suggestions}
}
function describe(site,project){
 const {scenes,title,saved}=site;
 const headings=scenes.map(s=>s.heading),lines=scenes.flatMap(s=>s.lines),suggestions=scenes.flatMap(s=>s.suggestions);
 const head=headings[0],titles=unique([title,...scenes.map(s=>s.p.place)]).join(' · ');
 const clues=[...headings,...lines];
 const fields={};
 const put=(key,v,source,mode='推断')=>{
  const model=suggestions.find(s=>s.field===key);
  if(!v&&model){v=model.value;source=model.source;mode='模型推断'}
  fields[key]={value:saved[key]??v??'',mode:saved[key]!=null?'导演确认':v?mode:'待确认',source,initial:v}
 };
 const modes=unique(scenes.map(s=>s.p.space).filter(v=>['内','外','内外'].includes(v)));
 const kind=modes.length>1?'内外':modes[0]||(outdoors.test(titles)?'外':indoors.test(titles)?'内':'');
 const spaceSource=scenes.find(s=>s.p.space)?.heading||head;
 put('space',kind,spaceSource,modes.length&&/[内外]|INT\.|EXT\./i.test(spaceSource.text)?'原文':'推断');
 const profile=profiles.find(([re])=>re.test(titles));
 const gate=entrance.test(titles)||/门前|门楼|门岗/.test(titles);
 const level=/幼儿园|小学|初中|高中|中学|大学|学院/;
 const education=profile?.[1]==='校园';
 const campusSource=education?clues.find(l=>level.test(l.text)):null;
 const grade=titles.match(level)?.[0]||campusSource?.text.match(level)?.[0];
 put('purpose',gate?(grade||profile?.[1]||titles)+'出入口':suggestions.find(s=>s.field==='purpose')?.value||title,
  campusSource||suggestions.find(s=>s.field==='purpose')?.source||head,gate?'推断':suggestions.some(s=>s.field==='purpose')?'模型推断':'场次');
 for(const [key,re] of Object.entries(markers)){
  const source=clues.find(l=>re.test(l.text));
  const global=key==='region'||key==='period'?project.story.brief?.synopsis||'':'';
  const found=source?.text.match(re)?.[0]||global.match(re)?.[0];
  put(key,found,source||(found?{text:global,at:'故事设定'}:null),source?'原文':'推断')
 }
 if(gate&&education&&!fields.traffic.value){
  const people=/大学|学院/.test(grade||'')?'步行与车辆分流，保留校内道路':/小学|幼儿园/.test(grade||'')?'学生通行与接送等候分区':'集中进出与等候分区';
  put('traffic',people,campusSource||head)
 }
 const explicit=lines.find(l=>/(?:左|右)(?:侧|边)?(?:的)?(?:出?入口|门)|门在[左右]/.test(l.text));
 const glass=lines.find(l=>/无窗|没有窗|不透光的密室|窗前|窗边|窗旁|窗下|窗外/.test(l.raw));
 const interior=fields.space.value==='内';
 const fixed=site.sets.length===1?site.sets[0]:null;
 const shell=fixed?.shell;
 const version=fixed&&{at:'定版',text:fixed.title};
 put('door',explicit?(/右/.test(explicit.text)?'right':'left'):shell?.door||'',explicit||version,explicit?'原文':'定版');
 put('window',glass?(/无窗|没有窗|不透光的密室/.test(glass.raw)?'no':'yes'):shell?(shell.window?'yes':'no'):'',
  glass||version,glass?'原文':'定版');
 const extra=suggestions.filter(s=>s.field==='areas').flatMap(s=>splitAreas(s.value));
 const through=scenes.flatMap(s=>s.routes).filter(r=>r.nodes?.length>1&&!r.nodes.some(t=>t.includes('待定')));
 const inferred=gate?[profile?.[2]||'内部通路','主入口',profile?.[3]||'外部通路']:
  /街|道路|公路|巷/.test(titles)&&!interior?['道路纵深','沿街边界','行人通路']:
  /走廊|通道|楼道/.test(titles)?['通道两端','沿线出入口']:
  interior?[title,'出入口','相邻通道']:[title,'来向','去向'];
 const physical=scenes.flatMap(s=>s.areas);
 const outsideAreas=gate?['两侧围界',...(education?['校门前场','人行通道']:[])]:[];
 const zones=unique([...inferred,...outsideAreas,...physical.map(a=>a.v),...through.flatMap(r=>r.nodes),...extra]);
 put('areas',zones.join('、'),physical[0]?.source||head);
 const connections=unique([...through.map(r=>r.nodes.join(' → ')),...suggestions.filter(s=>s.field==='connections').map(s=>s.value),
  gate?inferred.join(' ↔ '):interior&&!/走廊|通道|楼道/.test(titles)?'相邻通道 ↔ 出入口 ↔ '+title:'']);
 put('connections',connections.join('；'),through[0]?.source||suggestions.find(s=>s.field==='connections')?.source||head);
 const width=Math.max(0,...scenes.flatMap(s=>s.visible.map(n=>site.actors.get(n)?.bodyWidth||0)));
 site.fields=fields;
 site.zones=splitAreas(fields.areas.value);
 site.width=width;
 site.needsPassage=gate||scenes.some(s=>s.routes.some(r=>entrance.test(r.text)||/进|出|穿过|通过|通往/.test(r.text)));
 site.issues=[];
 if(modes.length>1)site.issues.push('同一地点含内外景，核对边界和朝向');
 if(!fields.space.value)site.issues.push('缺资料 · 内外景待确认');
 if(gate&&!fields.condition.value)site.issues.push('缺资料 · 出入口规模待确认');
 if(gate&&education&&!grade&&!level.test(fields.purpose.value))site.issues.push('缺资料 · 学段不明，保留公共入口和集散空间');
 if(site.sets.length>1)site.issues.push('有多个布景版本，须按场次核对');
 if(site.sets.length&&site.sets.some(t=>t.shell&&fields.door.value&&t.shell.door!==fields.door.value))site.issues.push('入口方向与已有定版不一致');
 for(const s of scenes)for(const a of s.areas)if(saved.areas&&!site.zones.some(z=>z.includes(a.v)))
  site.issues.push('第 '+s.n+' 场原文提到「'+a.v+'」，未列入确认区域');
 site.issues=unique(site.issues);
 return site
}
export function spaceNeeds(project){
 const cast=castDesign(project),registry=new Map(project.registry.map(r=>[r.uid,r])),places=new Map();
 for(const [i,p] of project.story.parts.entries()){
  const row=registry.get(p.site);
  if(!places.has(p.site))places.set(p.site,{id:p.site,title:row?.name||p.place,saved:row?.design||{},scenes:[],sets:(project.sets||[]).filter(t=>t.site===p.site),actors:new Map()});
  const site=places.get(p.site),s=record(p,i+1,project,cast);
  site.scenes.push(s);
  for(const name of s.visible)site.actors.set(name,cast.get(name))
 }
 for(const site of places.values()){
  site.floor=floorOf(project,site.id);
  describe(site,project)
 }
 return {places,cast}
}
