import {stature,breadth,rules} from './scale.js';
import {physicalLine} from './shot-intent.js';

const digits='零一二三四五六七八九';
function years(s){
 if(!s)return;
 if(/^\d+$/.test(s))return Number(s);
 const [a,b]=s.replace('两','二').split('十');
 return b===undefined?digits.indexOf(a):(a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)
}
function tall(text){
 const m=text.match(/(?:身高|个子|高约|高达)?\s*(?:(\d{2,3})(?:\s*(?:厘米|公分|cm)|(?=，|、|。|$))|([012](?:\.\d{1,2}))\s*(?:米|m)|([一二12])米([一二三四五六七八九零\d]{1,2}))/i);
 if(!m)return;
 if(m[1]&&!/(?:厘米|公分|cm|身高|个子|高约|高达)/i.test(m[0]))return;
 const digit=v=>/\d/.test(v)?v:digits.indexOf(v);
 const n=m[1]?+m[1]:m[2]?Math.round(+m[2]*100):Number([m[3],...m[4]].map(digit).join('').padEnd(3,'0'));
 if(n>=55&&n<=260)return n
}
function role(text){
 const a=/姐姐|妹妹|妈妈|阿姨|奶奶|女儿|母亲|外婆|姑姑|女士|妇人|女子|女孩|女生|女性|少女|姑娘|女童|女学生|(?:^|[，、,（( ])女(?:$|[，、,）) ])/;
 const b=/哥哥|弟弟|爸爸|爷爷|叔叔|儿子|父亲|外公|男孩|男子|男生|男性|少年郎|男童|男学生|(?:^|[，、,（( ])男(?:$|[，、,）) ])/;
 return a.test(text)===b.test(text)?undefined:a.test(text)?'a':'b'
}
// Design proxies in centimetres. These numbers are editable staging estimates,
// not biometric predictions. A relationship alone never implies a minor.
function estimate(age,text){
 if(age!=null){
  const bounds=[[0,60],[3,95],[6,117],[9,135],[12,151],[15,164],[18,170]];
  for(let i=1;i<bounds.length;i++){
   const [end,h]=bounds[i],[start,low]=bounds[i-1];
   if(age<=end)return Math.round(low+(h-low)*(age-start)/(end-start))
  }
  return 170
 }
 const younger=/弟弟|妹妹|低年级|一年级|二年级/.test(text);
 const elder=/姐姐|哥哥|高年级|五年级|六年级/.test(text);
 if(/幼儿园|幼童|学龄前/.test(text))return 102;
 if(/小学[生童]|小学[一二三四五六]|小学生|儿童|小男孩|小女孩|孩子|孩童/.test(text))return younger?122:elder?145:133;
 if(/初中生|中学生|初[一二三]学生|青少年|高中生|少年|少女/.test(text))return younger?151:elder?165:160;
 if(/学生|上学/.test(text))return younger?140:elder?161:158;
 return 170
}
const visible=(p,n)=>!p.info?.assets?.some(a=>a.type==='people'&&a.name===n&&a.voiceOnly);
function clues(a,line,src,exact){
 const age=years(line.match(/([零一二三四五六七八九十两\d]{1,3})\s*岁/)?.[1]);
 const h=tall(line),k=role(line);
 if(age>=0&&age<=120)a.ages.push({v:age,src,exact});
 if(h)a.heights.push({v:h,src,exact});
 if(k)a.kinds.push({v:k,src,exact});
 if(/上学|学生|年级|幼童|儿童|少年|少女|小学|孩子|幼儿园|孩童|小男孩|小女孩|弟弟|妹妹|姐姐|哥哥/.test(line))a.hints.push({line,src})
}
const facts=(rows)=>rows.find(r=>r.exact)||rows[0];
export function castDesign(project,revised){
 const registry=new Map(project.registry?.map(r=>[r.uid,r]));
 const actors=new Map(),stages=new Map(project.scenes.map(s=>[s.uid,s]));
 const source=project.story?.source?.split(/\r?\n/)||[];
 const parts=(project.story?.parts||[]).map(p=>revised&&revised.uid===p.uid?revised:p);
 for(const [idx,p] of parts.entries()){
  const stage=stages.get(p.link);
  const lines=(p.lines||[]).filter(physicalLine);
  for(const [i,name] of (p.people||[]).entries()){
   if(!visible(p,name))continue;
   const known=registry.get(p.cast?.[i]);
   const id=known?.name===name?known.uid:project.registry?.find(r=>r.kind==='people'&&r.name===name)?.uid;
   const saved=registry.get(id)?.design||{};
   if(!actors.has(name)){
    const a={id,name,saved,scenes:[],ages:[],heights:[],kinds:[],hints:[],existing:[],warnings:[]};
    actors.set(name,a);clues(a,name,'角色名 · '+name,true)
   }
   const a=actors.get(name);
   a.scenes.push(idx+1);
   const item=stage?.items[p.bindings?.find(b=>b.type==='people'&&b.name===name)?.item]||
    Object.values(stage?.items||{}).find(o=>!o.hide&&['a','b'].includes(o.kind)&&o.name===name);
   if(item&&['a','b'].includes(item.kind))a.existing.push({item,n:idx+1});
   for(const asset of p.info?.assets||[])if(asset.type==='people'&&asset.name===name)
    clues(a,asset.detail,'第 '+(idx+1)+' 场角色说明 · '+asset.detail,false);
   for(const t of lines){
    if(!t.includes(name))continue;
    const rest=t.slice(t.indexOf(name)+name.length).trim();
    const head=t.slice(0,t.indexOf(name)).match(/(?:[\d一二三四五六七八九十两]{1,3}岁(?:的)?|小学生|初中生|高中生|小男孩|小女孩|姐姐|哥哥|弟弟|妹妹)$/)?.[0]||'';
    const description=rest.match(/^(?:[（(][^）)]{1,60}[）)]|(?:[，,、 ]|今年|是|身高|年仅|才|刚满|高约|[0-9])[^。；，,动作走跑冲抱把看拿]{0,30})/)?.[0]||'';
    if(head||description)clues(a,head+description,'第 '+(idx+1)+' 场 · '+t,true);
    if(/上学|放学/.test(t)&&!/(送|接).{0,12}(上学|放学)/.test(t))a.hints.push({line:'上学',src:'第 '+(idx+1)+' 场 · '+t})
   }
  }
 }
 // Cast lists and character notes can be outside scene bodies. Limit to
 // declarative records with a named subject; never mine arbitrary dialogue.
 for(const [i,t] of source.entries()){
  if(!/岁|身高|厘米|公分|\d\s*cm|学生|年级|幼童|姐姐|哥哥|妹妹|弟弟/i.test(t))continue;
  const list=t.match(/^\s*(?:出场人物|出场角色|人物|角色|演员|人物设定|角色设定|人物小传)\s*[:：]\s*(.*)$/)?.[1];
  if(list===undefined&&i>=(parts[0]?.start??0))continue;
  for(const a of actors.values()){
   const name=a.name,raw=(list??t).trim();
   const at=raw.indexOf(name);
   if(at<0||at>0&&!/[\s、,，；;]$/.test(raw.slice(0,at)))continue;
   const desc=raw.slice(at+name.length).trim();
   if(!/^[:：,，(（]/.test(desc))continue;
   const body=desc.match(/^[（(]([^）)]{1,64})[）)]/)?.[1]||desc.split(/[、;；]/)[0].slice(0,64);
   clues(a,body,'原稿第 '+(i+1)+' 行 · '+name+body,true)
  }
 }
 const pending=[];
 for(const a of actors.values()){
  const {saved,existing,warnings}=a,prior=existing[0]?.item;
  const first=prior&&'第 '+existing[0].n+' 场已有白模';
  const height=facts(a.heights),age=facts(a.ages),kind=facts(a.kinds);
  a.age=saved.age??age?.v;
  a.kind=saved.kind??prior?.kind??kind?.v;
  a.placeholder=!a.kind;
  a.kindSource=saved.kind?'导演确认':first||kind?.src||'外形待确认，暂用区分同场人物的白模';
  a.ageSource=saved.age!=null?'导演确认':age?.src||'未说明年龄';
  const desc=[a.name,...a.hints.map(h=>h.line)].join(' ');
  const usePrior=prior&&saved.height==null&&saved.age==null;
  a.height=saved.height??(usePrior?Math.round(stature(prior)*100):height?.v??estimate(a.age,desc));
  a.heightSource=saved.height?'导演确认':usePrior?first:height?.src||
   '估算 · '+(a.age!=null?a.age+' 岁':a.hints.at(-1)?.src||'年龄不明，按成人占位');
  if(!height&&!usePrior&&!saved.height&&a.age==null&&a.height===170)a.heightSource='估算 · 年龄不明，按成人占位';
  a.usePrior=!!usePrior;
  for(const [label,rows] of [['年龄',a.ages],['身高',a.heights],['外形',a.kinds]]){
   if(new Set(rows.map(r=>r.v)).size>1)warnings.push(label+'依据不一致 · '+[...new Set(rows.map(r=>r.src))].slice(0,3).join(' / '))
  }
  if(existing.some(({item})=>Math.abs(stature(item)*100-a.height)>1||item.kind!==a.kind))
   warnings.push('已有片场尺度或外形不同，保留原场');
  if(usePrior&&height&&Math.abs(height.v-a.height)>1)warnings.push('原稿或角色说明为 '+height.v+' cm，已有白模为 '+a.height+' cm');
  if(!a.kind)pending.push(a)
 }
 // Unknown roles are colour placeholders only. Allocate distinct colours for
 // co-stars deterministically, independent of script or cast-list order.
 for(const a of pending.sort((u,v)=>u.name<v.name?-1:1)){
  let balance=0;
  for(const b of actors.values())if(b.kind&&b.scenes.some(n=>a.scenes.includes(n)))balance+=b.kind==='a'?1:-1;
  a.kind=balance>0?'b':'a'
 }
 for(const a of actors.values()){
  const o=a.existing[0]?.item;
  a.size=a.usePrior?o.size:a.height/100/rules.base.height;
  a.bodyWidth=a.usePrior?breadth(o):Math.min(1,Math.max(.25,Math.round(a.height*.32)/100));
  a.body={kind:a.kind,size:a.size,bodyWidth:a.bodyWidth}
 }
 return actors
}
