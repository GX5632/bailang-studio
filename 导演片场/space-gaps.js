import {catalog} from './catalog.js';
import {solidRear,shellEntry} from './landmarks.js';
import {layoutFloor,requiredLegs,itinerary,floorClearance} from './floor-plan.js';

export function assessSite(brief,previews=[],models){
 const spaces=[],gaps=[],seen=new Set();
 const add=(type,text,n)=>gaps.push({type,text,n});
 for(const note of brief.issues)add(note.startsWith('缺资料')?'缺资料':'待核对',note.replace(/^缺资料 · /,''));
 const f=brief.fields;
 if(brief.floor){
  const flat=layoutFloor(brief.floor,floorClearance(Math.max(.48,brief.width)));
  const byActor=new Map([...brief.actors.values()].map(a=>[a.id,a.bodyWidth]));
  const legs=requiredLegs(brief.floor,new Map([[brief.id,brief]]));
  const cell=flat.cells.find(n=>n.sites.includes(brief.id));
  spaces.push({label:'平面设计 · 未落成三维',name:cell.name,dim:cell.w+' × '+cell.d+' m',extra:flat.cells.length+' 个区域 · '+flat.edges.length+' 处连接',objects:[]});
  for(const note of flat.problems)add('平面冲突',note);
  for(const leg of legs){
   if(leg.missing.length)add('区域待指定',leg.source+' · '+leg.missing.join('、'));
   else{
    const width=byActor.get(leg.actor);
    const layout=width?layoutFloor(brief.floor,floorClearance(width)):flat;
    if(!itinerary(layout,leg.ids))add('不可通行',leg.source+' · '+leg.names.join(' → '))
   }
  }
 }
 const examine=(s,label,n)=>{
  if(!s||seen.has(s))return;
  seen.add(s);
  const template=catalog.find(t=>t.key===s.template);
  const shell=s.shell,objects=Object.values(s.items).filter(o=>!o.hide&&!['lamp','a','b'].includes(o.kind));
  const name=shell?'独立房间':template?.name||'未知布景';
  const dim=shell?[shell.w,shell.d,shell.h].join(' × ')+' m':template?.size||'尺寸待核';
  const extra=shell?[shell.door?(shell.door==='left'?'左后':'右后')+'入口':'未开门',shell.window?'有窗':'无窗'].join(' · '):solidRear(template)?'后侧连续实墙':'出入口未验证';
  spaces.push({label,n,name,dim,extra,objects:objects.map(o=>o.name)});
  if(f.space.value==='外'&&(shell||template?.tags?.includes('内景'))||f.space.value==='内'&&template?.tags?.includes('外景'))add('空间冲突',label+'与要求的内外景不符',n);
  if(brief.needsPassage){
   if(solidRear(template))add('不可通行',label+'后侧是连续实墙，穿越需另开入口',n);
   else if(shell&&!shell.door)add('不可通行',label+'没有门洞',n);
   else if(shell&&[...brief.actors.values()].some(a=>(!n||a.scenes.includes(n))&&(a.height>shellEntry.height*100||a.bodyWidth>shellEntry.width)))
    add('不可通行',label+'入口净空不足，核对人物和门洞',n);
   else add('待核对',label+(shell?'需补核门外连接与全程净空':'尚无完整入口通行数据'),n)
  }
  if(shell&&f.window.value&&shell.window!==(f.window.value==='yes'))add('空间冲突',label+'窗户状态不符',n);
  if(shell&&f.door.value&&shell.door!==f.door.value)add('空间冲突',label+'入口方向不符',n)
 };
 for(const set of brief.sets)examine(set,'定版 · '+set.title);
 const rows=models&&[...models.values()];
 for(const scene of brief.scenes){
  const {n,stage}=scene,take=previews.find(t=>t.n===n);
  const s=stage||take?.s;
  examine(s,'第 '+n+' 场 · '+(stage?'已搭建':'预览'),n);
  const items=Object.values(s?.items||{}).filter(o=>!o.hide);
  for(const prop of scene.props){
   const match=o=>o?.name===prop.name||o?.aliases?.includes(prop.name);
   const item=items.find(o=>match(o)||match(models?.get(o.asset?.id)));
   if(item&&!item.standin)continue;
   if(item?.standin)add('白模替身',prop.name+' · 待匹配正式模型',n);
   else if(rows&&!rows.some(match))add('缺模型',prop.name+' · 当前清单无同名或别名匹配',n);
   else add(s?'待补搭':'待匹配',prop.name+(prop.shot?' · 第 '+prop.shot+' 镜主体':''),n)
  }
  if(s?.shell&&scene.routes.some(r=>r.nodes?.length>2))add('待补搭','单间未描述连续路线 · '+scene.routes.find(r=>r.nodes?.length>2).nodes.join(' → '),n);
  if(!s&&!brief.sets.length&&scene.routes.length)add('待搭建',scene.routes.map(r=>r.text).join(' · '),n)
 }
 if(!seen.size)add('待搭建',brief.zones.join('、'));
 else if(f.connections.value)add('待核对','相邻区域与完整通路 · '+f.connections.value);
 for(const a of brief.actors.values())for(const w of a.warnings)add('人物尺度',a.name+' · '+w);
 return {spaces,gaps}
}
