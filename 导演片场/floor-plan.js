// A floor is a design document, not a replacement for a frozen set. Only
// topology and dimensions are durable. Derive shared boundaries once per solve.
const id=()=>crypto.randomUUID();
const round=x=>Math.round(x*1000)/1000;
export const floorOf=(project,site)=>project.registry.find(row=>row.floor?.members.includes(site))?.floor;
const axis=n=>n.side==='axis';
const roomName=/门口|正门|大门|入口|前台|客厅|玄关|卧室|主卧|次卧|厨房|餐厅|卫生间|洗手间|浴室|书房|阳台|走廊|过道|门厅|大厅|办公室|会议室|诊室|病房|候诊区|教室|库房|站台|车间|更衣室|后院|院子|车库|楼梯间/;
const outside=/门口|正门|大门|入[口户]|出入口|门外|校门|门前|门岗/;
const home=/住宅|公寓|卧室|厨房|客厅|主卧|次卧|玄关|卫生间|浴室|家中|出租屋/;
const street=/街|巷|路口|道路|大道|公路/;
const corridors=/走廊|过道|通道|过厅/;
const regionName=t=>t.replace(/[\s·—/－-]/g,'');
function building(site){
 // Only a named building stem can suggest sharing. Never infer a connection
 // from two consecutive cuts, two generic room names or similar templates.
 const name=regionName(site.title);
 const match=name.match(/^(.+?(?:一家|家|宅|公寓|别墅|小区|酒店|车站|医院|学校|小学|中学|大学|大厦|公司|剧院|工厂|会所|办公楼|图书馆))(?:的)?(.*)$/);
 if(!match||match[2]&&!roomName.test(match[2]))return '';
 return match[1]
}
export function suggestedGroup(project,places,site){
 const known=floorOf(project,site.id);
 if(known)return known.members.filter(uid=>places.has(uid));
 const stem=building(site);
 return [site.id,...[...places.values()].filter(b=>stem&&b.id!==site.id&&building(b)===stem&&
  !floorOf(project,b.id)&&!b.scenes.some(s=>s.p.siteAs)&&!site.scenes.some(s=>s.p.siteAs)).map(b=>b.id)]
}
const limits={width:[.8,200],depth:[.8,200],opening:[.35,80],position:[0,100]};
export function validateFloor(raw,owner,byId,used){
 const fail=()=>{throw Error('空间平面图的区域、尺度或连接无效')};
 const valid=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(k);
 if(!raw||raw.version!==1||!Array.isArray(raw.members)||raw.members[0]!==owner||
  !Array.isArray(raw.nodes)||!raw.nodes.length||raw.nodes.length>96)fail();
 for(const uid of raw.members){
  if(byId.get(uid)!=='place'||used.has(uid))fail();
  used.add(uid)
 }
 const ids=new Set(),parents=new Set(),sites=new Set();
 const nodes=raw.nodes.map((n,i)=>{
  if(!n||!valid(n.id)||!valid(n.edge)||ids.has(n.id)||ids.has(n.edge)||n.edge===n.id||
   !['axis','left','right'].includes(n.side)||!['inside','outside','path'].includes(n.type)||
   !['both','in','out','closed'].includes(n.direction)||typeof n.name!=='string'||!n.name.trim()||
   n.name.length>64||/[\x00-\x1f]/.test(n.name)||!Array.isArray(n.sites))fail();
  ids.add(n.id);ids.add(n.edge);
  if(!i&&!axis(n)||axis(n)&&n.parent!==''||!axis(n)&&!parents.has(n.parent))fail();
  if(axis(n))parents.add(n.id);
  for(const k of n.sites){
   if(sites.has(k)||!raw.members.includes(k))fail();
   sites.add(k)
  }
  const node={id:n.id,edge:n.edge,parent:n.parent,name:n.name,side:n.side,type:n.type,direction:n.direction,sites:[...n.sites]};
  for(const [f,[lo,hi]] of Object.entries(limits)){
   if(!Number.isFinite(n[f])||n[f]<lo||n[f]>hi)fail();
   node[f]=n[f]
  }
  return node
 });
 if(sites.size!==raw.members.length)fail();
 return {version:1,members:[...raw.members],nodes}
}
export function storeFloor(project,floor){
 const owner=project.registry.find(t=>t.uid===floor.members[0]);
 if(!owner)throw Error('平面图的主地点已变化');
 const used=new Set(project.registry.filter(t=>t!==owner).flatMap(r=>r.floor?.members||[]));
 owner.floor=validateFloor(floor,owner.uid,new Map(project.registry.map(r=>[r.uid,r.kind])),used);
 return owner.floor
}
export function zone(name,side,parent,type='inside',width=4,depth=3.6,opening=1){
 return {id:id(),edge:id(),name:name.slice(0,64),side,parent,type,width,depth,opening,position:50,direction:'both',sites:[]}
}
function nameFor(site){
 const text=regionName(site.title),stem=building(site);
 return stem?text.slice(stem.length).replace(/^的/,'')||text:text
}
export function proposeFloor(places,members){
 const sites=members.map(uid=>places.get(uid)).filter(Boolean);
 const nodes=[],labels=sites.map(s=>[s.title,s.fields.purpose.value].join(' ')).join(' ');
 const gate=outside.test(labels),residential=home.test(labels);
 const open=gate||sites.some(s=>['外','内外'].includes(s.fields.space.value));
 const capacity=sites.map(s=>s.fields.condition.value+' '+s.fields.traffic.value).join(' ');
 const busy=/大型|宽敞|开阔|人群|人潮|集中|车流|人山人海|拥挤|车辆/.test(capacity);
 const compact=/小型|狭窄|小户型|狭小/.test(capacity);
 const span=compact?1:busy?2:1.45;
 const campus=/校园|校门|学校|小学|中学|大学|学院/.test(labels);
 const outdoorOnly=open&&!gate&&sites.every(s=>!['内','内外'].includes(s.fields.space.value));
 const add=(name,type,w,d,opening)=>nodes.push(zone(name,'axis','',type,w,d,opening));
 if(open){
  if(gate||street.test(labels)){
   add('街道','outside',round(14*span),6,4);
   add(gate?'入口前场':'沿街步道','outside',round(10*span),round(4*span),round(8*span))
  }else add('外部通路','outside',8,4,4);
  if(gate){
   add(campus?'校内主路':'入口内侧',campus?'outside':'path',round(8*span),round(5*span),round((campus?3.2:1.8)*span))
  }
  if(outdoorOnly)add('道路延伸','outside',round(11*span),10,Math.min(nodes.at(-1).width-.5,round(6*span)))
 }
 if(!outdoorOnly&&(!campus||!gate||sites.some(s=>['内','内外'].includes(s.fields.space.value)))){
  if(residential){
   add('玄关','inside',2.2,1.9,1.05);
   add('客厅','inside',compact?3.6:5,compact?3.8:4.6,1.65);
   add('走廊','path',1.55,3,1.2)
  }else{
   if(gate||sites.length>1)add('大厅','inside',7,5,2);
   add('通道','path',busy?3:2,4,1.5)
  }
 }
 const hub=nodes.at(-1);
 const equivalent=n=>/^(走廊|过道|通道|相邻通道)$/.test(n)?nodes.find(t=>t.type==='path'&&corridors.test(t.name)):
  /^(街道|大街|马路|道路)$/.test(n)?nodes.find(t=>t.name==='街道'):
  outside.test(n)?nodes.find(t=>t.name==='入口前场'):null;
 const ensure=(name,site)=>{
  const hit=nodes.find(n=>n.name===name)||equivalent(name);
  if(hit)return hit;
  const fit=site?.sets.length===1&&site.sets[0].shell;
  const out=site?.fields.space.value==='外'||/院子|后院|广场|巷口|路口|小巷/.test(name);
  const small=/卫生间|浴室|储物间|洗手间/.test(name);
  const side=nodes.filter(n=>n.parent===hub.id).length%2?'right':'left';
  const n=zone(name,side,hub.id,out?'outside':'inside',fit?.w||(out?8:small?2.4:residential?3.6:5.5),
   fit?.d||(out?4.5:small?2.2:residential?3.4:4.8),out?2.6:small?.85:1.05);
  nodes.push(n);return n
 };
 for(const site of sites){
  const name=nameFor(site);
  let node=equivalent(name);
  if(!node&&street.test(name)&&site.fields.space.value==='外')node=nodes.find(n=>n.name==='街道');
  if(!node)node=ensure(name,site);
  const door=site.fields.door.value;
  if(door&&!node.sites.length)node.position=door==='left'?25:75;
  node.sites.push(site.id)
 }
 for(const site of sites)for(const name of site.zones){
  if(nodes.length>=96)break;
  if(!name||name===site.title||name.length>64||/^(入口|出口|出入口|侧门|门口|门外|门内|主入口|正门|相邻通道|门前|街道纵深|道路纵深|来向|去向|两侧围界|窗边|窗前)$/.test(name))continue;
  if((site.saved.areas||roomName.test(name)||/路口|巷口|小巷|院子|后院/.test(name))&&!nodes.some(n=>n.name.includes(name)))ensure(name)
 }
 if(residential){
  if(nodes.length<96&&!nodes.some(n=>/卧室|主卧|次卧/.test(n.name)))ensure('卧室');
  if(nodes.length<96&&!nodes.some(n=>/卫|浴|洗手间/.test(n.name)))ensure('卫生间')
 }
 return {version:1,members:[...members],nodes}
}
export function floorClearance(width){
 return Math.ceil((width+.14)*100-1e-7)/100
}
export function layoutFloor(floor,clearance=.68){
 const cells=[],edges=[],problems=[];
 const chain=floor.nodes.filter(axis);
 const make=(node,x,z,d=node.depth)=>{
  const cell={...node,x:round(x),z:round(z),d:round(d),w:node.width};
  cells.push(cell);return cell
 };
 const link=(a,b,side)=>{
  const horizontal=side==='axis';
  const length=horizontal?Math.min(a.w,b.w):b.d;
  const max=round(length-.16),width=Math.min(b.opening,max);
  const mid=round((b.position/100-.5)*(max-width));
  const x=horizontal?mid:a.x+(side==='left'?-1:1)*a.w/2;
  const z=horizontal?b.z+b.d/2:b.z+mid;
  const edge={id:b.edge,a:a.id,b:b.id,x:round(x),z:round(z),width,horizontal,direction:b.direction};
  if(b.opening>max+.001)edge.reason='开口超出共享边界';
  else if(b.direction==='closed')edge.reason='入口封闭';
  else if(width<clearance||Math.min(a.w,a.d,b.w,b.d)<clearance)edge.reason='净宽不足';
  if(edge.reason)problems.push(a.name+' ↔ '+b.name+' · '+edge.reason);
  edges.push(edge)
 };
 let back=0,previous;
 for(const h of chain){
  const groups=['left','right'].map(side=>floor.nodes.filter(n=>n.parent===h.id&&n.side===side));
  const depth=Math.max(h.depth,...groups.map(g=>g.reduce((n,v)=>n+v.depth,0)));
  const cell=make(h,0,back-depth/2,depth);
  if(previous)link(previous,cell,'axis');
  for(const g of groups){
   let pos=back;
   for(const n of g){
    const sign=n.side==='left'?-1:1;
    const side=make(n,sign*(h.width+n.width)/2,pos-n.depth/2);
    link(cell,side,n.side);pos-=n.depth
   }
  }
  previous=cell;back-=depth
 }
 return {cells,edges,problems,clearance}
}
export function traceFloor(plan,start,end){
 const cells=new Map(plan.cells.map(n=>[n.id,n]));
 if(!cells.has(start)||!cells.has(end))return null;
 const queue=[start],seen=new Map([[start,null]]);
 for(const node of queue){
  if(node===end)break;
  for(const edge of plan.edges){
   if(edge.reason)continue;
   const next=edge.a===node&&edge.direction!=='out'?edge.b:edge.b===node&&edge.direction!=='in'?edge.a:null;
   if(next&&!seen.has(next)){seen.set(next,{node,edge});queue.push(next)}
  }
 }
 if(!seen.has(end))return null;
 const ids=[end],doors=[],points=[];
 while(seen.get(ids[0])){
  const {node,edge}=seen.get(ids[0]);ids.unshift(node);doors.unshift(edge)
 }
 for(const [i,key] of ids.entries()){
  const room=cells.get(key);
  const here=doors[i-1],next=doors[i];
  const port=e=>[e.horizontal?e.x:room.x,e.horizontal?room.z:e.z];
  if(here)points.push(port(here));
  points.push([room.x,room.z]);
  if(next)points.push(port(next),[next.x,next.z])
 }
 const distance=points.slice(1).reduce((v,[x,z],i)=>v+Math.hypot(x-points[i][0],z-points[i][1]),0);
 return {ids,doors,points,distance:round(distance)}
}

// Preserve stops from the script. Never turn an unresolved stop into an
// apparently successful shortcut between the remaining endpoints.
export function requiredLegs(floor,places){
 const legs=[];
 const find=(label,site)=>{
  const exact=floor.nodes.filter(n=>n.name===label);
  if(exact.length)return exact.length===1?exact[0]:null;
  if(label===site.title)return floor.nodes.find(n=>n.sites.includes(site.id));
  const aliases=/^(通道|相邻通道|走廊|过道)$/.test(label)?corridors:
   /^(正门|校门|大门|主入口|门口|入口|出入口)$/.test(label)?/入口前场|玄关|门厅/:
   /^(街道|道路|马路|大街)$/.test(label)?/^街道$/:null;
  if(!aliases)return;
  const matches=floor.nodes.filter(n=>aliases.test(n.name));
  return matches.length===1?matches[0]:null
 };
 for(const uid of floor.members){
  const site=places.get(uid);if(!site)continue;
  const add=(values,source,actor)=>{
   const names=values.map(v=>v.trim()).filter((v,i,arr)=>v&&v!==arr[i-1]);
   if(names.length<2)return;
   const nodes=names.map(v=>find(v,site));
   const missing=names.filter((v,i)=>!nodes[i]);
   legs.push({names,source,actor,missing,ids:nodes.map(n=>n?.id)})
  };
  for(const s of site.scenes)for(const r of s.routes){
   const name=r.who?.[0],actor=site.actors.get(name);
   const nodes=r.nodes?.length?r.nodes:r.text.split(/[→↔]/);
   add(nodes,'第 '+s.n+' 场'+(name?' · '+name:''),actor?.id)
  }
  if(site.saved.connections)for(const path of site.saved.connections.split(/[;；]/))
   add(path.split(/(?:→|↔|->|通往|直通)/),'导演确认')
 }
 return legs
}
export function itinerary(plan,ids){
 if(ids.length<2)return null;
 const result={ids:[ids[0]],distance:0,doors:[],points:[]};
 for(let i=1;i<ids.length;i++){
  const leg=traceFloor(plan,ids[i-1],ids[i]);
  if(!leg)return null;
  result.ids.push(...leg.ids.slice(1));result.distance=round(result.distance+leg.distance);
  result.doors.push(...leg.doors);result.points.push(...leg.points)
 }
 return result
}
