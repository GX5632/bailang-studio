import {esc} from './desk.js';
import {episodes,partGroups} from './episodes.js';
import {cutStart,cutLength,cutAt,orderOf} from './cuts.js';
import {aspect} from './format.js';
import {actor} from './space-record.js';
import {assets} from './atoms.js';
import {library} from './space-intent.js';
import {preload} from './space-panel.js';
import {draftVersion,existingVersion,reviewVersion,commitVersions,restoreVersions,reviewStamp} from './set-revision.js';
import {outputIssues} from './output-source.js';

const number=i=>String(i+1).padStart(2,'0');
const option=(value,text)=>'<option value="'+esc(value)+'">'+esc(text)+'</option>';
const line=(title,text,warn=false)=>'<div class="revisionLine'+(warn?' check':'')+'"><b>'+esc(title)+'</b><span>'+esc(text)+'</span></div>';
function evidence(p,s,report){
 const picked=p.registry.flatMap(a=>a.versions.filter(v=>v.stage===s.uid).map(v=>({...v,final:a.selected===v.uid})));
 const receipts=(p.prints||[]).filter(r=>r.refs.some(ref=>ref.stage===s.uid)).slice().reverse();
 const out=receipts.map(r=>{
  const {issues,prior}=report?.sources.find(t=>t.r===r)||{issues:outputIssues(p,r),prior:[]};
  const ref=r.refs.find(t=>t.stage===s.uid),index=s.shots.findIndex(c=>c.uid===ref.shot);
  const cam=ref.shot?(index>=0?'CAM '+number(index):'原镜已移除')+' · '+ref.time.toFixed(2)+' 秒':r.refs.length+' 场';
  const version=p.sets?.find(t=>t.uid===ref.set);
  const status=issues.length?(prior.length?'已有变化':'待核对')+' · '+issues.join('、'):'来源一致';
  const final=picked.some(v=>v.uid===r.version&&v.final);
  return line(r.type+' · '+cam+(final?' · 已定版':'')+'　'+status,
   (version?.title||'独立布景')+' · '+r.width+' × '+r.height+' · '+r.mode+(r.fps?' · '+r.fps+' fps':'')+(r.model?' · '+r.model:'')+'\n'+r.name,issues.length>0)
 });
 for(const v of picked)if(!receipts.some(r=>r.version===v.uid))out.push(line('来源不完整'+(v.final?' · 已定版':''),v.path,true));
 return '<h3>取景与定版记录 · '+out.length+'</h3>'+(out.join('')||'<p>本场暂无已登记的取景。旧图和外部文件保留原样。</p>')
}
function details(p,s,r){
 if(!r)return evidence(p,s);
 const blocked=[...new Set(r.blocked)];
 const changes=[...r.changes,...r.routes.map(t=>t.label+' · '+t.reason+' · '+(t.changed?'重排动线':'保留原动作'))];
 return blocked.map(t=>line('冲突 · 本场未采用',t,true)).join('')+
  line('布景与动线',changes.join('\n')||'仅记录版本来源，保留本场设置')+
  (r.protected.length?line('手调与原有轨道已保护',r.protected.join('、')):'')+
  r.cameras.map(c=>'<button data-check-shot="'+c.i+'" class="'+(c.issue&&!c.changed||c.axis?'check':'')+'">'+esc(c.label+'　'+(c.protect?'已保护':c.changed?c.mode:'保留')+
    (c.issue?' · '+c.issue+(c.changed?' → 已重构':' · 请复核'):'')+(c.axis?' · 跨轴':'')+' ↗')+'</button>').join('')+
  [...new Set(r.notes)].map(t=>line('提示',t,true)).join('')+evidence(p,s,r)
}
export function openVersions({get,part,preview,apply}){
 const p=get(),token=reviewStamp(p),story=p.story,groups=partGroups(story),eps=episodes(story.parsed);
 const sites=p.registry.find(a=>a.uid===part.site);
 const fixed=(p.sets||[]).filter(t=>t.site===part.site);
 const peers=story.parts.flatMap((q,i)=>{
  const s=p.scenes.find(s=>s.uid===q.link);
  if(!s||q.site!==part.site)return [];
  return [{part:q,s,i,episode:eps[groups[i]].no,label:'第 '+eps[groups[i]].no+' 集 · 场 '+number(i)}]
 });
 const origin=peers.find(t=>t.part===part),undo=p.setUndo;
 const last=undo&&fixed.find(t=>t.uid===undo.set);
 const dialog=document.createElement('dialog');dialog.id='versionReview';dialog.setAttribute('aria-label','跨集改戏');
 dialog.innerHTML='<header><strong>跨集改戏</strong><span>'+esc(sites.name)+' · '+peers.length+' 场</span><div class="spacer"></div>'+
  (last?'<button id="restoreSets">撤回上次采用 · '+undo.entries.length+' 场</button>':'')+
  '<button data-exit aria-label="关闭跨集改戏">✕</button></header>'+
  '<div class="revBody"><aside class="revControls"><h3>布景来源</h3><select id="versionBase" aria-label="布景来源">'+
  option('','从本场另存新版')+fixed.slice().reverse().map(v=>option(v.uid,v.title)).join('')+'</select>'+
  '<div id="versionFields"></div><label class="revToggle"><input type="checkbox" id="revisionSolve" checked> 重排受影响的动线和机位</label>'+
  '<h3>同地点场次</h3><p>点击场次预览，勾选后才会采用。未勾选的场次维持原样。</p><div id="revisionPeers"></div></aside>'+
  '<main><div class="revToolbar"><strong id="revName"></strong><div class="spacer"></div><button id="revIso" aria-pressed="true">轴测</button><button id="revCamera" aria-pressed="false">实际取景</button></div>'+
  '<div id="revFrames"><figure><figcaption>当前片场</figcaption><canvas id="revLeft"></canvas></figure><figure><figcaption>所选布景 · 预览</figcaption><canvas id="revRight"></canvas></figure></div>'+
  '<div class="revToolbar"><button id="revPlay">▶ 同步预演</button><input id="revTime" type="range" min="0" step=".01" value="0" aria-label="剪辑时刻"><output id="revClock"></output></div>'+
  '<div id="revCuts"></div><div id="revisionReport"></div></main></div>'+
  '<footer><span role="status" id="revStatus"></span><div class="spacer"></div><button data-exit>取消</button><button id="revUse" class="primary" disabled>采用所选场次</button></footer>';
 const $=id=>dialog.querySelector('#'+id),select=$('versionBase'),time=$('revTime'),status=$('revStatus'),right=$('revisionReport');
 let draft,current=origin,serial=0,frame=0,camera=false,working=false;
 const reports=new Map(),chosen=new Set(),problems=new Map();
 const fresh=()=>get()===p&&reviewStamp(p)===token;
 function fail(message){status.textContent=message;status.className='check'}
 function pause(){cancelAnimationFrame(frame);frame=0;$('revPlay').textContent='▶ 同步预演'}
 function navigation(){
  $('revisionPeers').innerHTML=peers.map(({part:q,s,label},i)=>{
   const r=reports.get(i),issue=problems.get(i)||r?.blocked.length,used=fixed.find(v=>v.uid===s.setVersion);
   const status=issue?'需核对':chosen.has(i)?'待采用':r?'保留':'待预览';
   return '<div class="revPeer'+(current===peers[i]?' active':'')+'"><input type="checkbox" data-use="'+i+'" aria-label="采用到'+esc(label)+'" '+(issue||!r?'disabled ':'')+(chosen.has(i)?'checked':'')+'>'+
   '<button data-preview="'+i+'">'+esc(label)+(q===part?' · 本场':'')+'<small>'+esc(q.head)+'</small><small>'+esc(used?.title||'独立布景')+' · '+s.shots.length+' 镜 · '+status+'</small></button></div>'
  }).join('');
  $('revUse').disabled=!chosen.size||working;
  $('revUse').textContent='采用所选 '+chosen.size+' 场';
  status.className='';
  status.textContent=working?'正在核对原版、本场和新版…':chosen.size?'将修改 '+[...chosen].map(i=>peers[i].label).join('、')+'。灯光和定版保留。':'请选择要采用的场次。原片场未修改。'
 }
 function draw(){
  const i=peers.indexOf(current),r=reports.get(i);
  if(!r||!dialog.open)return;
  const cursor=Number(time.value),at=cutAt(current.s,cursor);
  const show=(s,id)=>{
   const paths=camera?null:Object.values(s.items).filter(o=>!o.hide&&actor(o)&&o.keys).map(o=>({keys:o.keys,color:o.kind==='a'?'#ffad77':'#72d6ff'}));
   preview(s,camera?at.i:-1,$(id),aspect(story.brief?.ratio),at.time,paths,!!frame,1)
  };
  show(current.s,'revLeft');show(r.next,'revRight');
  $('revClock').textContent=cursor.toFixed(2)+' / '+Number(time.max).toFixed(2)+' 秒';
  $('revIso').setAttribute('aria-pressed',String(!camera));$('revCamera').setAttribute('aria-pressed',String(camera));
  for(const b of $('revCuts').children)b.setAttribute('aria-pressed',String(+b.dataset.checkShot===at.i))
 }
 async function inspect(i){
  pause();const seq=++serial;current=peers[i];const {s,part:q,label}=current;
  working=true;navigation();time.max=cutLength(s);time.value=0;
  $('revName').textContent=label+' · '+q.place;
  $('revFrames').style.visibility='hidden';$('revCuts').replaceChildren();right.innerHTML=evidence(p,s);right.scrollTop=0;
  try{
   if(!reports.has(i)){
    const entries=[...Object.values(s.items),...Object.values(draft.version.items)];
    const releases=new Set(entries.flatMap(o=>[o,...o.states||[]].filter(k=>k.asset).map(k=>k.asset.release)));
    if(releases.size>1)throw Error('引用多个模型版本，请先单独核对。本场不变。');
    const rows=await assets([...releases][0]||library.release);
    if(seq!==serial||!dialog.open)return;
    if(!fresh())throw Error('剧目已变化，请重新打开');
    const r=reviewVersion(p,q,draft,rows,$('revisionSolve').checked);
    await preload([s,r.next]);
    if(seq!==serial||!dialog.open)return;
    reports.set(i,r);problems.delete(i)
   }
   const r=reports.get(i);right.innerHTML=details(p,s,r);
   $('revCuts').innerHTML=orderOf(s).map(k=>'<button data-check-shot="'+k+'">CAM '+number(k)+'</button>').join('');
   draw();$('revFrames').style.visibility='visible'
  }catch(e){
   if(seq!==serial)return;
   problems.set(i,e.message);reports.delete(i);chosen.delete(i);
   right.innerHTML=line('保留原片场',e.message,true)+evidence(p,s)
  }finally{
   if(seq===serial){working=false;navigation();if(problems.has(i))fail(problems.get(i))}
  }
 }
 function reset(){
  chosen.clear();reports.clear();problems.clear();inspect(peers.indexOf(current))
 }
 function fields(){
  draft=select.value?existingVersion(p,select.value):draftVersion(p,origin.s);
  const v=draft.version,base=fixed.find(t=>t.uid===v.parent),container=$('versionFields');
  container.innerHTML='<p>来源 · '+esc(base?.title||peers.find(t=>t.s.uid===v.source)?.label||'已存版本')+(draft.add.length===2?'　首次采用时一并保存原布景。':'')+'</p>';
  if(!select.value){
   const items=Object.entries(v.items);
   container.insertAdjacentHTML('beforeend','<label>版本名<input maxlength="28" id="revTitle" value="'+esc(v.title)+'"></label>'+
    (v.shell?'<div class="revInputs"><label>后墙入口<select id="revDoor"><option value="left">左侧</option><option value="right">右侧</option><option value="">无</option></select></label><label>左墙窗<select id="revWindow"><option value="1">有</option><option value="0">无</option></select></label></div>':'')+
    (items.length?'<label>固定陈设<select id="revObject">'+items.map(([id,o],i)=>option(id,number(i)+'　'+o.name)).join('')+'</select></label>'+
     '<div class="revInputs">'+['x','z','yaw'].map((k,i)=>'<label>'+['X 米','Z 米','朝向 °'][i]+'<input type="number" step="'+(i===2?5:.1)+'" data-rev-axis="'+k+'"></label>').join('')+'</div>':'')+
    '<p>仅复制静态陈设及房间。本场表演、道具状态与灯光不传给其他场。</p>');
   $('revTitle').oninput=e=>{v.title=e.target.value.trim()};
   if(v.shell){
    $('revDoor').value=v.shell.door;$('revWindow').value=String(+v.shell.window);
    $('revDoor').onchange=e=>{v.shell.door=e.target.value;reset()};
    $('revWindow').onchange=e=>{v.shell.window=e.target.value==='1';reset()}
   }
   if(items.length){
    const inputs=container.querySelectorAll('[data-rev-axis]');
    const item=()=>v.items[$('revObject').value];
    const fill=()=>{for(const el of inputs)el.value=+item()[el.dataset.revAxis].toFixed(3)};
    $('revObject').onchange=fill;fill();
    for(const el of inputs)el.onchange=()=>{
     const k=el.dataset.revAxis,value=el.valueAsNumber;
     if(!Number.isFinite(value)||Math.abs(value)>(k==='yaw'?180:100)){fill();return fail('请输入有效的坐标或角度')}
     item()[k]=value;reset()
    }
   }
  }
  reset()
 }
 dialog.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-exit')){dialog.close();return}
  if(b.dataset.preview!==undefined)return inspect(+b.dataset.preview);
  if(b.id==='restoreSets'){
   if(!confirm('将恢复 '+undo.entries.map(v=>v.before.name).join('、')+' 采用前的布景、动作和机位。已另存的版本和历史文件保留。继续？'))return;
   try{
    if(!fresh())throw Error('剧目已变化，请重新打开');
    const next=restoreVersions(p,token);dialog.close();apply(next,'已撤回上次布景采用')
   }catch(e){fail(e.message)}
   return
  }
  if(b.id==='revUse'){
   try{
    if(!fresh())throw Error('剧目已变化，请重新预览');
    const next=commitVersions(p,draft,[...chosen].map(i=>reports.get(i)),token);
    dialog.close();apply(next,'已采用 '+chosen.size+' 场 · 可撤回本次采用')
   }catch(e){fail(e.message)}
   return
  }
  if(working||!reports.has(peers.indexOf(current)))return;
  if(b.id==='revPlay'){
   if(frame)return pause();
   if(+time.value>=+time.max)time.value=0;
   const start=performance.now()-Number(time.value)*1000;
   function tick(now){time.value=(now-start)/1000;draw();if(+time.value>=+time.max)pause();else frame=requestAnimationFrame(tick)}
   b.textContent='暂停';frame=requestAnimationFrame(tick);return
  }
  pause();
  if(b.dataset.checkShot!==undefined){
   camera=true;const i=+b.dataset.checkShot,r=reports.get(peers.indexOf(current));
   const point=r.cameras.find(c=>c.i===i)?.time,start=cutStart(current.s,i);
   time.value=start+(point===undefined?0:point-cutAt(current.s,start).time)
  }else if(b.id==='revCamera'||b.id==='revIso')camera=b.id==='revCamera';
  draw()
 };
 dialog.onchange=e=>{
  if(e.target.dataset.use===undefined)return;
  const i=+e.target.dataset.use;
  if(e.target.checked)chosen.add(i);else chosen.delete(i);
  navigation()
 };
 time.oninput=()=>{pause();draw()};
 select.onchange=fields;$('revisionSolve').onchange=reset;
 dialog.onclose=()=>{serial++;pause();dialog.remove()};
 document.body.append(dialog);dialog.showModal();fields()
}
