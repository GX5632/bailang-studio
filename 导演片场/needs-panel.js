import {prepareScript,spaceNeeds} from './space-needs.js';
import {placeFields,castFields,readDesign} from './design-record.js';
import {assessSite} from './space-gaps.js';
import {esc} from './desk.js';
import {showFloor} from './floor-panel.js';

const labels={space:'内外景',purpose:'地点用途',period:'年代',region:'地区',condition:'规模与建设条件',traffic:'人流与容量',door:'入口位置',window:'窗户',areas:'关键区域',connections:'相邻关系与通路',kind:'白模外形',height:'身高 cm',age:'年龄'};
const picks={a:'A 型',b:'B 型',yes:'有窗',no:'无窗',left:'左后',right:'右后'};
const numbers=ns=>'第 '+ns.join('、')+' 场';
const source=s=>s?esc((s.n?'第 '+s.n+' 场 · ':'')+s.at+'　'+s.text):'';
function control(row,key,value,mode,proof){
 const spec=(row.kind==='place'?placeFields:castFields)[key];
 const label=(row.kind==='people'?row.name+' ':'')+labels[key];
 const attrs='aria-label="'+esc(label)+'" data-key="'+key+'" data-id="'+esc(row.uid)+'"';
 const field=typeof spec==='number'?(spec>100?
  '<textarea rows="2" maxlength="'+spec+'" '+attrs+'>'+esc(value)+'</textarea>':
  '<input maxlength="'+spec+'" '+attrs+' value="'+esc(value)+'" placeholder="待确认">'):
  typeof spec[0]==='number'?'<input type="number" min="'+spec[0]+'" max="'+spec[1]+'" '+attrs+' value="'+esc(value)+'" placeholder="未知">':
  '<select '+attrs+'><option value="">自动</option>'+spec.map(v=>'<option value="'+v+'" '+(value===v?'selected':'')+'>'+esc(picks[v]||v)+'</option>').join('')+'</select>';
 return '<div class="needField '+(spec>100?'wide':'')+'"><div><label>'+labels[key]+'</label><small>'+esc(mode)+'</small>'+
  '<button type="button" data-confirm="'+key+'" title="确认当前值" aria-label="确认'+esc(label)+'" '+(row.design?.[key]!=null||value==null||value===''?'hidden':'')+'>✓</button>'+
  '<button type="button" data-reset="'+key+'" data-id="'+esc(row.uid)+'" title="恢复自动判断" aria-label="恢复'+esc(label)+'" '+(row.design?.[key]!=null?'':'hidden')+'>↶</button></div>'+field+
  (proof?'<details><summary>查看依据</summary>'+proof+'</details>':'')+'</div>'
}
function cueList(s){
 const line=(label,v)=>v?'<p><em>'+label+'</em>'+v+'</p>':'';
 const events=rows=>rows.map(r=>'<span title="'+source(r.source)+'">'+esc(r.model?'模型推断 · ':'')+esc(r.text)+' <small>'+esc(r.source.at)+'</small></span>').join('<br>');
 return '<article class="needCue"><b>第 '+s.n+' 场　'+esc(s.p.place)+'</b> <small>'+esc([s.p.when,s.stage?'已有片场':'待搭建'].filter(Boolean).join(' · '))+'</small>'+
  line('出镜',esc(s.visible.join('、')))+
  line('区域',esc([...new Set(s.areas.map(a=>a.v))].join('、')))+
  line('路线',events(s.routes)||'原文未指定移动路线')+line('视线',events(s.sights))+line('状态',events(s.changes))+
  line('入画',s.props.map(r=>'<span title="'+source(r.source)+'">'+esc(r.name)+(r.shot?' · 镜 '+r.shot:'')+'</span>').join('、'))+
  '<details><summary>查看本场原文依据</summary>'+[s.heading,...s.lines,...s.props.map(r=>r.source)].map(source).join('<br>')+'</details></article>'
}
function placeCard(site,row){
 return '<div class="needFields">'+Object.entries(site.fields).map(([key,f])=>control(row,key,f.value,f.mode,source(f.source))).join('')+'</div>'
}
function castCard(actor,row){
 const a=actor,origin=(k,t)=>a.saved[k]!=null?'导演确认':t;
 return '<article class="needActor" data-actor="'+esc(a.name)+'"><b>'+esc(a.name)+'</b>　<small>'+esc(numbers(a.scenes))+' · 体宽约 <span>'+Math.round(a.bodyWidth*100)+'</span> cm</small>'+
 '<div class="needFields">'+control(row,'age',a.age,origin('age',a.age==null?'待确认':'有依据'),esc(a.ageSource))+
 control(row,'height',a.height,origin('height',a.usePrior?'已有片场':a.heightSource.startsWith('估算')?'推断':'有依据'),esc(a.heightSource))+
 control(row,'kind',a.kind,origin('kind',a.placeholder?'占位':'有依据'),esc(a.kindSource))+'</div></article>'
}
function comparison(report,preview){
 return '<div><h3>已有空间</h3><small>'+(preview?'定版、已有片场及本轮候选':'定版与已搭建片场')+'</small>'+
 (report.spaces.map(s=>'<article><b>'+esc(s.label)+'</b><p>'+esc(s.name)+'<br>'+esc(s.dim)+'<br>'+esc(s.extra)+'</p>'+
 (s.objects.length?'<details><summary>陈设与道具 · '+s.objects.length+'</summary>'+esc(s.objects.join('、'))+'</details>':'')+'</article>').join('')||
 '<p class="needEmpty">暂无定版或片场<br>可先确认剧本要求</p>')+'</div><div><h3>需要补搭</h3><small>按差异核对，保留已建场次</small>'+
 (report.gaps.map(g=>'<article class="'+(['不可通行','空间冲突'].includes(g.type)?'blocked':'gap')+'"><b>'+esc(g.type)+'</b> <small>'+esc(g.n?'第 '+g.n+' 场':'')+'</small><p>'+esc(g.text)+'</p></article>').join('')||
 '<p class="needEmpty">暂无明确缺项<br>实际通行和取景仍需试拍</p>')+'</div>'
}
export function openNeeds({original,siteId,plan,commit}){
 const project=prepareScript(original),registry=new Map(project.registry.map(r=>[r.uid,r]));
 const d=document.createElement('dialog');
 d.id='needs';d.setAttribute('aria-label','地点方案');
 d.innerHTML='<form><header><strong>地点方案</strong><span></span><div class="spacer"></div><button type="button" id="needClose" aria-label="取消修改">✕</button></header>'+
 '<div class="needWork"><nav></nav><main><div class="needTop"><b></b><small></small></div><div class="needColumns"><section><h3>剧本要求</h3><div id="needTabs"><button type="button" data-page-key="site">空间</button><button type="button" data-page-key="people">人物尺度</button><button type="button" data-page-key="action">场次依据</button></div><div id="needEdit"></div></section><section id="needCompare"></section></div></main></div>'+
 '<footer><span id="needImpact" role="status"></span><div class="spacer"></div><button type="button" id="needCancel">取消</button><button type="submit" id="needSave" class="'+(plan?'primary':'')+'">'+(plan?'应用到搭景预览':'保存地点方案')+'</button>'+
 (!plan&&project.story.parts.some(p=>!p.link)?'<button type="submit" id="needBuild" class="primary">保存并预览搭景</button>':'')+'</footer></form>';
 const $=s=>d.querySelector(s),form=$('form');
 let data=spaceNeeds(project),key=data.places.has(siteId)?siteId:data.places.keys().next().value,page='site';
 if(!key)throw Error('没有可分析的场次');
 const changes=new Set();
 const before=new Map(project.registry.map(r=>[r.uid,JSON.stringify(r.design||{})]));
 const floorEdits=new Set();
 function report(){
  const site=data.places.get(key),preview=plan?.sites.find(s=>s.id===key);
  const checks=assessSite(site,preview?.result||[],plan?.byId);
  if(preview?.error)checks.gaps.unshift({type:'待核对',text:preview.error});
  $('#needCompare').innerHTML=comparison(checks,!!plan);
  const impact=project.story.parts.flatMap((p,i)=>changes.has(p.site)||p.cast.some(id=>changes.has(id))?[i+1]:[]);
  const status=$('#needImpact');
  status.textContent=impact.length?'影响 '+numbers(impact)+' · 已建片场保留原样'+(plan?'，应用后更新候选':''):
   plan?'修改仅在采用搭景后随剧目保存。':'修改随剧目保存。已有机位、人物和动作保持原样。';
  status.title=status.textContent
 }
 function render(){
  const site=data.places.get(key);
  $('header span').textContent=data.places.size+' 个地点　/　'+project.story.parts.length+' 场';
  $('nav').innerHTML='<h4>拍摄地点</h4>'+[...data.places.values()].map(b=>'<button type="button" aria-pressed="'+(b.id===key)+'" data-place="'+esc(b.id)+'">'+esc(b.title)+'<small>'+b.scenes.length+' 场 · '+b.actors.size+' 人</small></button>').join('');
  $('.needTop b').textContent=site.title;
  $('.needTop small').textContent=numbers(site.scenes.map(s=>s.n));
  $('#planFloor')?.remove();
  $('.needTop').insertAdjacentHTML('beforeend','<button type="button" id="planFloor">'+(site.floor?'共享平面图 · '+site.floor.nodes.length+' 区':'规划平面图')+'　›</button>');
  for(const b of d.querySelectorAll('[data-page-key]'))b.setAttribute('aria-pressed',String(b.dataset.pageKey===page));
  $('#needEdit').innerHTML=page==='site'?placeCard(site,registry.get(key)):page==='people'?
   [...site.actors.values()].map(a=>castCard(a,registry.get(a.id))).join('')||'<p>没有出镜角色</p>':site.scenes.map(cueList).join('');
  report()
 }
 function update(input,reset=false){
  const r=registry.get(input.dataset.id),k=input.dataset.key;
  if(!input.checkValidity())return;
  const v=input.value.trim().replace(/[\r\n\t]+/g,'；'),next={...r.design};
  if(reset||!v)delete next[k];else next[k]=input.type==='number'?Number(v):v;
  try{
   if(Object.keys(next).length)r.design=readDesign(r.kind,next);else delete r.design;
   if(!floorEdits.has(r.uid)&&before.get(r.uid)===JSON.stringify(r.design||{}))changes.delete(r.uid);else changes.add(r.uid);
   data=spaceNeeds(project);
   const field=input.closest('.needField');
   field.querySelector('[data-reset]').hidden=next[k]==null;
   field.querySelector('[data-confirm]').hidden=true;
   field.querySelector('small').textContent=next[k]!=null?'导演确认':'自动';
   for(const card of d.querySelectorAll('[data-actor]')){
    const a=data.cast.get(card.dataset.actor);
    card.querySelector('small span').textContent=Math.round(a.bodyWidth*100);
    for(const cell of card.querySelectorAll('input,select')){
     const attr=cell.dataset.key;
     if(cell!==input&&a.saved[attr]==null){
      cell.value=a[attr]??'';
      const note=cell.closest('.needField').querySelector('details');
      if(note)note.innerHTML='<summary>查看依据</summary>'+esc(a[attr+'Source']);
      if(attr==='height')cell.closest('.needField').querySelector('small').textContent=a.usePrior?'已有片场':a.heightSource.startsWith('估算')?'推断':'有依据'
     }
    }
   }
   report()
  }catch(e){input.setCustomValidity(e.message);$('#needImpact').textContent=e.message}
 }
 form.oninput=e=>{if(e.target.dataset.key)e.target.setCustomValidity('')};
 form.onchange=e=>{if(e.target.dataset.key)update(e.target)};
 form.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const t=b.dataset;
  if(b.id==='needCancel'||b.id==='needClose')return d.close();
  if(b.id==='planFloor'&&form.reportValidity()){
   showFloor(project,data,key,ids=>{
    for(const uid of ids){changes.add(uid);floorEdits.add(uid)}
    data=spaceNeeds(project);render()
   });
   return
  }
  if(t.confirm){update(b.closest('.needField').querySelector('[data-key]'));return}
  if(t.place||t.pageKey||t.reset){
   if(t.reset){
    const field=b.closest('.needField').querySelector('[data-key]');
    field.value='';field.setCustomValidity('');update(field,true)
   }else if(!form.reportValidity())return;
   key=t.place||key;page=t.pageKey||page;
   if(!t.reset)$('.needColumns').scrollTop=0;
   render()
  }
 };
 form.onsubmit=e=>{
  e.preventDefault();
  try{
   if(!form.reportValidity())return;
   commit(project,e.submitter?.id==='needBuild',changes,key);
   d.close()
  }catch(err){$('#needImpact').textContent=err.message}
 };
 d.onclose=()=>d.remove();document.body.append(d);render();d.showModal()
}
