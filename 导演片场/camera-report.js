import {cameraAt} from './camera-motion.js';
import {round,shotStart} from './motion.js';
import {stateAt} from './prop-state.js';
import {loaded} from './atoms.js';
import {primitives} from './space-intent.js';
import {reviewCut,subjects} from './space-framing.js';
import {shotEvidence} from './shot-review.js';
import {shotProtected} from './space-record.js';
import {orderOf} from './cuts.js';

function times(s,current){
 const shot=s.shots[s.at],base=shotStart(s),start=round(base+(shot.inSec||0));
 const end=round(base+(shot.outSec??shot.sec)),stop=round(end-.01);
 const list=new Set([start,round((start+stop)/2),stop]);
 if(current>=start&&current<end)list.add(current);
 const add=t=>{if(t>=start&&t<end)list.add(t)};
 for(const o of Object.values(s.items)){
  if(o.hide)continue;
  for(const k of o.states||[]){add(k.time);add(round(k.time-.01))}
  for(const k of o.keys||[])add(k.time)
 }
 for(const k of shot.frames||[])add(round(base+k.time));
 const ordered=[...list].sort((a,b)=>a-b);
 if(ordered.length<=12)return ordered;
 const selected=new Set(Array.from({length:11},(_,i)=>ordered[Math.round(i*(ordered.length-1)/10)]));
 if(current>=start&&current<end)selected.add(current);
 return [...selected].sort((a,b)=>a-b)
}
const labels={outside:'主体出画',blocked:'主体被挡',clear:'主体可见',hidden:'主体已隐藏',tiny:'主体过小或画面边缘',cropped:'主体贴边或裁切',missing:'模型缺失'};
export function cameraReport({scene,view,timeline,ratio,displayName,film,toast,part,change}){
 timeline.stop();
 const ids=Object.keys(scene.items).filter(id=>scene.items[id].kind!=='lamp');
 if(!ids.length)return toast('请先放入人物或道具');
 const current=timeline.time,shot=scene.shots[scene.at],samples=times(scene,current);
 const modal=document.createElement('dialog');modal.id='cameraReport';
 modal.innerHTML='<header><h2>机位检查</h2><select aria-label="检查主体"></select><button id="reportClose">关闭</button></header>'+
  '<p></p><div class="reportGrid"></div><small>按剪辑区间抽查，时间为本场表演时间。可见比例只计算画内轮廓，忽略半透明装饰和阴影。点击画面定位，检查不会改动机位。</small>';
 const sel=modal.querySelector('select'),grid=modal.querySelector('.reportGrid');
 if(samples.length===4)grid.classList.add('fourSamples');
 const rows=new Map(primitives.map(r=>[r.id,r]));
 for(const o of Object.values(scene.items))for(const obj of [o,...o.states||[]]){
  const r=obj.asset&&loaded(obj.asset)?.row;if(r)rows.set(r.id,r)
 }
 const source=part||{bindings:[]},intent=subjects(scene,shot,source,rows);
 const targets=intent.ids||[];
 const initial=ids.includes(scene.sel)?scene.sel:targets.length===1?targets[0]:ids.find(id=>!scene.items[id].hide);
 for(const id of ids)sel.add(new Option(displayName(id)+(scene.items[id].hide?' · 隐藏':''),id,false,initial===id));
 modal.querySelector('p').textContent=['CAM '+String(scene.at+1).padStart(2,'0'),shot.name,samples.length+' 个采样时刻',shot.target&&intent.error,targets.map(id=>scene.items[id].standin?displayName(id)+' · 替身':'').filter(Boolean).join('、')].filter(Boolean).join('　·　');
 document.body.append(modal);modal.showModal();
 modal.querySelector('#reportClose').onclick=()=>modal.close();
 const probe=view.inspector(ratio);
 let generation=0;
 modal.onclose=()=>{generation++;probe.dispose();modal.remove()};
 async function scan(){
  const id=sel.value,tag=++generation;
  grid.replaceChildren();grid.setAttribute('aria-busy','true');
  for(const time of samples){
   await new Promise(ok=>requestAnimationFrame(ok));
   if(!modal.open||generation!==tag)return;
   const b=document.createElement('button'),canvas=document.createElement('canvas');
   try{
    const state=stateAt(scene.items[id],time);
    view.frameAt(scene,time);
    view.film(cameraAt(scene,time,scene.at,true),canvas,384,'original',ratio);
    const r=state.asset&&!loaded(state.asset)?{verdict:'missing'}:probe.sample(id);
    const title=document.createElement('b'),caption=document.createElement('span');
    b.dataset.sample=time;b.dataset.verdict=r.verdict;
    title.textContent=time.toFixed(2)+' s　'+labels[r.verdict];
    caption.textContent=r.visible===undefined?'请核对主体和构图':'可见 '+r.visible+'% · '+
     (r.verdict==='blocked'?'主要遮挡 · '+(r.blocker?displayName(r.blocker):'场景结构'):'占画面 '+r.coverage.toFixed(1)+'%');
    b.append(canvas,title,caption);grid.append(b);
    b.onclick=()=>{modal.close();timeline.seek(time)}
   }catch(e){modal.close();toast('取景检查失败 · '+e.message);return}
   finally{view.frameAt(scene,current);film()}
  }
  grid.setAttribute('aria-busy','false')
 }
 if(scene.shell&&change){
  const check=document.createElement('button');check.id='checkScene';check.textContent='检查全场';
  sel.after(check);
  check.onclick=async()=>{
   ++generation;check.disabled=true;sel.hidden=true;
   grid.replaceChildren();grid.className='sceneChecks';grid.setAttribute('aria-busy','true');
   const initial=JSON.stringify(scene),changes=[],title=modal.querySelector('p');
   modal.querySelector('small').textContent='按剪辑顺序核对整镜。采用建议会替换勾选机位的构图、运镜和跟拍设置，保留动作与剪辑，可撤销。';
   let warnings=0;
   for(const [j,i] of orderOf(scene).entries()){
    title.textContent='检查中　'+(j+1)+' / '+scene.shots.length;
    await new Promise(ok=>requestAnimationFrame(ok));
    if(!modal.open)return;
    const locked=shotProtected(scene,scene.shots[i]);
    const r=reviewCut(scene,i,source,rows,ratio,null,!locked);
    const audit=shotEvidence(scene,i,source,rows,r);
    if(!audit.warnings.length&&!audit.proxies.length)continue;
    warnings++;
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.disabled=!r.shot;
    const issue=[...audit.warnings,...audit.proxies].join('、');
    const result=locked?'已保护 · 请手动核对':r.shot?r.mode+' · '+r.shot.mm+' mm'+(r.sideChange?' · 跨轴':''):'请手动核对';
    label.append(box,document.createTextNode('CAM '+String(i+1).padStart(2,'0')+'　'+scene.shots[i].name+'　·　'+issue+'　→　'+result));
    grid.append(label);
    if(r.shot)changes.push({box,i,shot:r.shot})
   }
   title.textContent=scene.shots.length+' 镜　·　'+warnings+' 镜待核对　·　'+changes.length+' 个可选方案';
   grid.setAttribute('aria-busy','false');check.remove();
   if(!changes.length)return;
   const select=document.createElement('button'),apply=document.createElement('button');
   select.textContent='全选建议';select.id='selectAngles';apply.id='applyAngles';apply.className='primary';
   const update=()=>{
    const n=changes.filter(v=>v.box.checked).length;apply.disabled=!n;apply.textContent='采用 '+n+' 个机位';
    select.textContent=n===changes.length?'取消全选':'全选建议'
   };
   select.onclick=()=>{const all=changes.every(v=>v.box.checked);for(const v of changes)v.box.checked=!all;update()};
   grid.onchange=update;update();modal.querySelector('header').append(select,apply);
   apply.onclick=()=>{
    if(initial!==JSON.stringify(scene)){title.textContent='片场已变更，请关闭后重新检查';return}
    modal.close();change(()=>{for(const v of changes)if(v.box.checked)scene.shots[v.i]=v.shot})
   }
  }
 }
 sel.onchange=scan;scan()
}
