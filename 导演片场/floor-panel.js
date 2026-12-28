import {esc} from './desk.js';
import {suggestedGroup,proposeFloor,floorOf,layoutFloor,traceFloor,storeFloor,zone,requiredLegs,itinerary,floorClearance} from './floor-plan.js';

const opt=(id,title,v)=>'<option value="'+esc(id)+'" '+(v===id?'selected':'')+'>'+esc(title)+'</option>';
const order=ns=>ns.map(n=>n.name).join(' → ');
const isAxis=n=>n.side==='axis';
function diagram(plan,selected,route,zoom,canvas){
 const {cells,edges}=plan;
 const left=Math.min(...cells.map(c=>c.x-c.w/2)),right=Math.max(...cells.map(c=>c.x+c.w/2));
 const top=Math.min(...cells.map(c=>c.z-c.d/2));
 const scale=Math.max(1,Math.min(68,(canvas.clientWidth-54)/(right-left),(canvas.clientHeight-54)/-top))*zoom;
 const x=v=>24+(v-left)*scale,y=v=>24+(v-top)*scale;
 const width=Math.ceil(x(right)+24),height=Math.ceil(y(0)+24);
 const trailPoints=route?.points.map(([a,b])=>[x(a),y(b)])||[];
 // Keep captions clear of the path and the moving marker, even in narrow passages.
 function caption(c,w,h,i){
  const X=x(c.x),Y=y(c.z);
  for(const [text,units] of [[c.name,true],[c.name,false],[String(i+1),false]]){
   const dx=Math.max(text.length*6,units?38:0)+5,dy=units?22:12;
   if(2*dx>w||2*dy>h)continue;
   const u=w/2-dx,v=h/2-dy;
   for(const [a,b] of [[0,0],[-u,0],[u,0],[0,-v],[0,v],[-u,-v],[u,-v],[u,v],[-u,v]]){
    const tx=X+a,ty=Y+b;
    if(trailPoints.some(([x1,y1],j)=>{
     const [x2,y2]=trailPoints[j-1]||[x1,y1];
     return Math.min(x1,x2)<tx+dx+5&&Math.max(x1,x2)>tx-dx-5&&Math.min(y1,y2)<ty+dy+5&&Math.max(y1,y2)>ty-dy-5
    }))continue;
    return '<text x="'+tx+'" y="'+(ty+(units?-5:4))+'">'+esc(text)+'</text>'+
     (units?'<text class="units" x="'+tx+'" y="'+(ty+14)+'">'+c.w+' × '+c.d+' m</text>':'')
   }
  }
  return ''
 }
 const rooms=cells.map((c,i)=>{
  const w=c.w*scale,h=c.d*scale;
  const fill=c.type==='outside'?'#253a38':c.type==='path'?'#2d3340':'#2a394c';
  const stroke=c.id===selected?'#ffd072':'#718398';
  return '<g data-cell="'+c.id+'" role="button" tabindex="0" aria-label="选择'+esc(c.name)+'"><title>'+esc(c.name)+' · '+c.w+' × '+c.d+' m</title><rect x="'+x(c.x-c.w/2)+'" y="'+y(c.z-c.d/2)+'" width="'+w+'" height="'+h+'" fill="'+(c.id===selected?'#52462e':fill)+'" stroke="'+stroke+'" stroke-width="'+(c.id===selected?3:1.7)+'"/>'+
   caption(c,w,h,i)+'</g>'
 }).join('');
 const doors=edges.map(e=>{
  const color=e.reason?'#ff906d':'#72e0bc',w=e.width*scale/2;
  const title=cells.find(c=>c.id===e.a).name+' ↔ '+cells.find(c=>c.id===e.b).name;
  return '<g data-cell="'+e.b+'" transform="translate('+x(e.x)+' '+y(e.z)+') rotate('+(e.horizontal?0:90)+')"><title>'+esc(title)+' · '+(e.reason||e.width+' m')+'</title><path d="M '+(-w)+' 0 H '+w+'" stroke="#171b21" stroke-width="8"/><path d="M '+(-w)+' -5 v10 M '+w+' -5 v10 M '+(-w)+' 0 H '+w+'" stroke="'+color+'" stroke-width="2"/></g>'
 }).join('');
 const path=trailPoints.map(([a,b],i)=>(i?'L':'M')+a+' '+b).join(' ');
 const trail=path?'<g pointer-events="none"><path d="'+path+'" fill="none" stroke="#ffd26b" opacity=".8" stroke-width="2.5" stroke-dasharray="6 4"/><circle r="5" fill="#ffd26b" cx="'+x(route.points[0][0])+'" cy="'+y(route.points[0][1])+'"/><circle r="5" fill="#ffd26b" cx="'+x(route.points.at(-1)[0])+'" cy="'+y(route.points.at(-1)[1])+'"/><circle r="7" fill="#fff6d6" stroke="#845a27" visibility="hidden"><animateMotion begin="indefinite" path="'+path+'" dur="'+Math.min(14,Math.max(1,route.distance/2.5))+'s" fill="freeze"/></circle></g>':'';
 return '<svg width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" aria-label="米制空间平面图">'+rooms+doors+trail+'</svg>'
}
export function showFloor(project,data,key,apply){
 const places=data.places,known=floorOf(project,key);
 let floor=structuredClone(known||proposeFloor(places,suggestedGroup(project,places,places.get(key))));
 const target=()=>floor.nodes.find(n=>n.sites.includes(key))||floor.nodes.at(-1);
 let selected=target().id,start=floor.nodes[0].id,end=selected===start?floor.nodes.at(-1).id:selected;
 if(target().name==='入口前场')end=floor.nodes.filter(isAxis).at(-1).id;
 let zoom=1,actor='',route,leg=-1,legs=[];
 const history=[];
 const dialog=document.createElement('dialog');dialog.id='floorMap';dialog.setAttribute('aria-label','空间平面图');
 dialog.innerHTML='<form><header><strong>空间平面图</strong><span id="floorTitle"></span><span class="spacer"></span><button type="button" id="floorUndo">撤回一步</button><button type="button" id="floorExit" aria-label="关闭平面图">✕</button></header>'+
 '<div class="floorLayout"><aside><h4>共用此图的地点</h4><div id="floorSites"></div><h4>区域与入口</h4><div id="floorNodes"></div><button type="button" id="floorAdd">＋ 新增区域</button></aside>'+
 '<section><div class="floorTools"><span>■ 室内　<span>■ 室外</span>　<em>━ 开口</em></span><span class="spacer"></span><button type="button" id="floorSmaller">−</button><button type="button" id="floorFit">适应</button><button type="button" id="floorBigger">＋</button></div>'+
 '<div id="floorCanvas"></div><div id="floorTest"></div></section><aside id="floorProps"></aside></div>'+
 '<footer><span id="floorReport" role="status"></span><span class="spacer"></span><button type="button" id="floorBack">取消</button><button type="submit" class="primary" id="floorApply">应用到地点方案</button></footer></form>';
 const $=id=>dialog.querySelector('#'+id),form=dialog.querySelector('form');
 const by=k=>floor.nodes.find(n=>n.id===k);
 const options=v=>floor.nodes.map(n=>opt(n.id,n.name,v)).join('');
 function snapshot(){history.push(structuredClone(floor));if(history.length>40)history.shift()}
 const field=(id,label,value,lo,hi)=>'<label>'+label+'<input data-field="'+id+'" value="'+esc(value)+'" required '+(lo?'type="number" min="'+lo+'" max="'+hi+'" step="0.01"':'maxlength="64"')+'></label>';
 const select=(id,label,values)=>'<label>'+label+'<select data-field="'+id+'">'+values+'</select></label>';
 function render(){
  if(!by(selected))selected=target().id;
  if(!by(start))start=floor.nodes[0].id;
  if(!by(end))end=target().id;
  const n=by(selected);
  const actors=[...data.cast.values()].filter(a=>floor.members.some(k=>places.get(k)?.actors.has(a.name)));
  const a=actors.find(p=>p.id===actor);
  if(!a)actor='';
  const clear=floorClearance(a?.bodyWidth??Math.max(.48,...actors.map(t=>t.bodyWidth)));
  const plan=layoutFloor(floor,clear);
  legs=requiredLegs(floor,places);
  const req=legs[leg];
  route=req?itinerary(plan,req.ids):traceFloor(plan,start,end);
  $('floorUndo').disabled=!history.length;
  $('floorTitle').textContent=(known?'已存方案 · 编辑副本':'推断草案')+'　'+floor.members.length+' 个地点 · '+floor.nodes.length+' 区';
  $('floorSites').innerHTML=[...places.values()].map(site=>{
   const has=floor.members.includes(site.id),other=floorOf(project,site.id);
   const locked=site.id===floor.members[0]||other&&other!==known;
   return '<div class="floorSite"><label><input type="checkbox" data-member="'+esc(site.id)+'" '+(locked?'disabled':'')+' '+(has?'checked':'')+'>'+esc(site.title)+' <small>'+site.scenes.map(t=>t.n).join('、')+' 场</small></label>'+
    (has?'<select aria-label="'+esc(site.title)+' 对应区域" data-assign="'+esc(site.id)+'">'+options(floor.nodes.find(t=>t.sites.includes(site.id)).id)+'</select>':'')+'</div>'
  }).join('');
  $('floorNodes').innerHTML=plan.cells.map((c,i)=>'<button type="button" data-cell="'+c.id+'" aria-pressed="'+(n.id===c.id)+'"><small>'+String(i+1).padStart(2,'0')+'</small>'+esc(c.name)+'</button>').join('');
  const before=plan.edges.find(e=>e.b===n.id);
  const shape=plan.cells.find(c=>c.id===selected);
  const sides=[['left','左侧'],['right','右侧']];
  const type=[['inside','室内'],['outside','室外'],['path','过渡区']];
  const dir=[['both','双向'],['in','仅进入本区'],['out','仅离开本区'],['closed','封闭']];
  const choices=(list,v)=>list.map(([k,t])=>opt(k,t,v)).join('');
  $('floorProps').innerHTML='<h4>区域属性</h4>'+field('name','名称',n.name)+select('type','环境',choices(type,n.type))+
   '<div class="floorPair">'+field('width','宽 · 米',n.width,.8,200)+field('depth',isAxis(n)?'最小进深 · 米':'进深 · 米',n.depth,.8,200)+'</div>'+
   (shape.d!==n.depth?'<small>容纳两侧房间后进深 '+shape.d+' m</small>':'')+
   (!isAxis(n)?select('parent','连接区域',floor.nodes.filter(isAxis).map(t=>opt(t.id,t.name,n.parent)).join(''))+select('side','所在一侧',choices(sides,n.side)):'<p>主通路 · 空间依次相邻</p>')+
   (before?'<h4>共用开口</h4><p>'+esc(by(before.a).name)+' ↔ '+esc(n.name)+'</p>'+
    field('opening','净宽 · 米',n.opening,.35,80)+
    '<label>沿边界位置 <output>'+n.position+'%</output><input data-field="position" type="range" min="0" max="100" value="'+n.position+'"></label>'+
    select('direction','通行条件',choices(dir,n.direction))+(before.reason?'<p class="floorWarn">'+esc(before.reason)+'</p>':''):'')+
    (!isAxis(n)?'<button type="button" id="floorRemove" '+(n.sites.length?'disabled title="请先将关联地点改到其他区域"':'')+'>移除此区</button>':'')+
    '<p>开口位置、通行条件由相邻两侧共用。图中仅检查边界和净宽，未计家具及表演遮挡。</p>';
  $('floorCanvas').innerHTML=diagram(plan,selected,route,zoom,$('floorCanvas'));
  const choicesOfPath=legs.length?'<select id="floorLeg" aria-label="剧本路线">'+opt('-1','自由试走',String(leg))+legs.map((r,i)=>opt(String(i),r.source+'　'+r.names.join(' → '),String(leg))).join('')+'</select>':'';
  $('floorTest').innerHTML=choicesOfPath+'<div><select id="floorFrom" aria-label="试走起点">'+options(start)+'</select><button type="button" id="floorSwap" title="交换起终点">⇄</button><select id="floorTo" aria-label="试走终点">'+options(end)+'</select>'+
    '<select id="floorActor" aria-label="试走角色">'+opt('','最宽角色',actor)+actors.map(v=>opt(v.id,v.name,actor)).join('')+'</select>'+
    '<button type="button" id="floorWalk" '+(!route?.distance?'disabled':'')+'>▶ 试走</button></div>'+
    '<p class="'+(route?'':'floorWarn')+'">'+(route?esc(order(route.ids.map(by)))+'　·　'+route.distance.toFixed(1)+' m':req?.missing.length?'待指定区域 · '+esc(req.missing.join('、')):'无法通行 · 请检查开口、方向和净宽')+'　·　预留 '+clear+' m</p>';
  $('floorReport').textContent=plan.problems.length?plan.problems.join('　/　'):'仅保存平面设计。返回地点方案后再确认，不改动已有片场。';
  $('floorReport').classList.toggle('floorWarn',!!plan.problems.length);
  $('floorAdd').disabled=floor.nodes.length>=96
 }
 function chooseCell(el){
  leg=-1;selected=el.dataset.cell;end=selected;render()
 }
 form.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&e.target.matches('input[data-field]')){
   e.preventDefault();if(e.target.reportValidity())e.target.blur()
  }
  if(e.target.matches('g[data-cell]')&&[' ','Enter'].includes(e.key)){e.preventDefault();chooseCell(e.target)}
 };
 form.onclick=e=>{
  const b=e.target.closest('[data-cell],button');if(!b)return;
  if(['floorBack','floorExit'].includes(b.id))return dialog.close();
  if(b.id==='floorWalk'){
   const animation=dialog.querySelector('animateMotion');if(animation){animation.parentElement.setAttribute('visibility','visible');animation.beginElement()}
   return
  }
  if(b.id==='floorApply'||!form.reportValidity())return;
  if(b.dataset.cell)return chooseCell(b);
  if(b.id==='floorSwap'){leg=-1;[start,end]=[end,start]}
  if(b.id==='floorUndo'&&history.length){leg=-1;floor=history.pop()}
  if(b.id==='floorFit')zoom=1;
  if(b.id==='floorSmaller')zoom=Math.max(.45,zoom/1.25);
  if(b.id==='floorBigger')zoom=Math.min(4,zoom*1.25);
  if(b.id==='floorAdd'){
   snapshot();const anchor=by(selected),parent=isAxis(anchor)?anchor.id:anchor.parent;
   const child=zone('区域 '+(floor.nodes.length+1),'right',parent);
   floor.nodes.push(child);leg=-1;selected=end=child.id
  }
  if(b.id==='floorRemove'&&!isAxis(by(selected))&&!by(selected).sites.length){
   leg=-1;
   snapshot();floor.nodes=floor.nodes.filter(n=>n.id!==selected)
  }
  render()
 };
 form.oninput=e=>{
  if(e.target.dataset.field==='position')e.target.parentElement.querySelector('output').textContent=e.target.value+'%';
  if(e.target.dataset.field==='name')e.target.setCustomValidity(e.target.value.trim()?'':'请输入区域名称')
 };
 form.onchange=e=>{
  const input=e.target,t=input.dataset,value=input.value;
  if(!form.reportValidity())return;
  if(t.field){
   snapshot();by(selected)[t.field]=['range','number'].includes(input.type)?Number(value):value.trim()
  }else if(t.member){
   leg=-1;
   snapshot();
   if(input.checked){
    if(floor.nodes.length>=96){history.pop();input.checked=false;return}
    floor.members.push(t.member);
    const site=places.get(t.member),n=zone(site.title,'left',floor.nodes.filter(isAxis).at(-1).id,site.fields.space.value==='外'?'outside':'inside');
    n.sites.push(t.member);floor.nodes.push(n);selected=end=n.id
   }else{
    floor.members=floor.members.filter(id=>id!==t.member);
    for(const n of floor.nodes)n.sites=n.sites.filter(id=>id!==t.member)
   }
  }else if(t.assign){
   leg=-1;
   snapshot();for(const n of floor.nodes)n.sites=n.sites.filter(id=>id!==t.assign);
   by(value).sites.push(t.assign);selected=end=value
  }else if(input.id==='floorLeg'){
   leg=Number(value);const req=legs[leg];
   if(req){start=req.ids[0];end=req.ids.at(-1);actor=req.actor||''}
  }else if(input.id==='floorFrom'){leg=-1;start=value}
  else if(input.id==='floorTo'){leg=-1;end=value}
  else if(input.id==='floorActor')actor=value;
  render()
 };
 form.onsubmit=e=>{
  e.preventDefault();
  try{
   if(!floor.members.includes(key)&&!known)throw Error('请保留当前地点');
   storeFloor(project,floor);apply(new Set([...known?.members||[],...floor.members]));dialog.close()
  }catch(err){$('floorReport').textContent=err.message}
 };
 const resize=new ResizeObserver(()=>{if(dialog.open)render()});
 dialog.onclose=()=>{resize.disconnect();dialog.remove()};document.body.append(dialog);dialog.showModal();render();resize.observe($('floorCanvas'))
}
