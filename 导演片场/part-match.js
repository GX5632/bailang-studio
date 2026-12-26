import {episodes,partGroups} from './episodes.js';
import {identifyPart} from './cuts.js';

// Resolve the whole episode before inheriting a single link. Never consume an
// old stage just because an inserted scene took its heading or source offset.
const norm=t=>t.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
function indexOf(story){
 const list=episodes(story.parsed),groups=partGroups(story);
 const buckets=new Map();
 story.parts.forEach((p,i)=>{
  const ep=list[groups[i]],no=ep.no;
  if(list.some(other=>other!==ep&&other.no===no))return;
  const key=JSON.stringify([no,norm(p.place)]);
  if(!buckets.has(key))buckets.set(key,[]);
  const lines=p.lines.filter(l=>l!==p.head&&!/^(道具|人物|角色|出场人物)[：:]/.test(l)).map(norm).filter(Boolean);
  buckets.get(key).push({p,lines,body:lines.join('\n'),time:norm(p.when)+'|'+p.space})
 });
 return buckets
}
export function matchParts(next,old){
 const prior=indexOf(old),matches=new Map();
 for(const [key,b] of indexOf(next)){
  const a=prior.get(key);if(!a)continue;
  const used=new Set();
  // Identical repeated dialogue may be indistinguishable. Preserve the group
  // only when every heading and line in this group is still in the same order.
  if(a.length===b.length&&a.every(({p,body,time},i)=>p.head===b[i].p.head&&body===b[i].body&&time===b[i].time)){
   b.forEach((q,i)=>matches.set(q.p,a[i].p));continue
  }
  function unique(test){
   const pairs=[];
   for(const q of b){
    if(matches.has(q.p))continue;
    const hits=a.filter(t=>!used.has(t)&&test(t,q));
    if(hits.length===1&&b.filter(u=>!matches.has(u.p)&&test(hits[0],u)).length===1)pairs.push([q,hits[0]])
   }
   for(const [q,t] of pairs){matches.set(q.p,t.p);used.add(t)}
  }
  unique((t,q)=>!!t.body&&t.body===q.body&&t.time===q.time);
  unique((t,q)=>!!t.body&&t.body===q.body);
  unique((t,q)=>t.lines.some(l=>l.length>=5&&q.lines.includes(l)));
  if(a.length===1&&b.length===1)unique(()=>true);
  else if(a.length===b.length){
   // A lone revision between unchanged scenes can retain its take. If
   // several plausible scenes remain, ask for a manual link instead.
   unique((t,q)=>used.size===a.length-1&&t.p.head===q.p.head&&t.time===q.time)
  }
 }
 return matches
}
// A new breakdown can use a different parser and different scene boundaries.
// Carry over already reviewed episodes verbatim when only another episode
// changed. Retain their absolute source line positions relative to the header.
export function intactEpisodes(next,old){
 if(!old.parsed||old.parsed===next.parsed)return next.parts;
 const a=episodes(old.parsed),b=episodes(next.parsed);
 if(a.length===1&&b.length===1)return next.parts;
 const left=partGroups(old),right=partGroups(next);
 return b.flatMap((ep,i)=>{
  const group=next.parts.filter((_,j)=>right[j]===i);
  const k=a.findIndex(v=>v.no===ep.no);
  if(k<0||a[k].body!==ep.body||a.filter(v=>v.no===ep.no).length!==1||b.filter(v=>v.no===ep.no).length!==1)return group;
  const prev=old.parts.filter((_,j)=>left[j]===k);
  if(!prev.length||!prev.some(t=>t.link||t.drafts?.length||t.edited?.length||t.info)||next.report&&prev.some(t=>!t.info))return group;
  const offset=ep.line-a[k].line;
  return prev.map(t=>({...structuredClone(t),start:Math.max(ep.line,t.start+offset)}))
 })
}
export function inheritParts(parts,parsed,old){
 const pairs=matchParts({parts,parsed},old);
 for(const p of parts){
  const prior=pairs.get(p);
  identifyPart(p,prior);
  if(!prior)continue;
  p.link=prior.link;
  for(const k of ['place','space','when','people','props'])if(prior.edited?.includes(k))p[k]=structuredClone(prior[k]);
  if(prior.edited)p.edited=[...prior.edited];
  if(prior.info&&prior.edited?.includes('body'))p.info=structuredClone(prior.info);
  else if(prior.info&&p.lines.join('\n')===prior.lines.join('\n')&&p.when===prior.when&&p.space===prior.space)p.info=structuredClone(prior.info);
  p.bindings=prior.bindings.filter(b=>p[b.type].includes(b.name))
 }
 return intactEpisodes({parts,parsed},old)
}
export function revisionWarnings(old,next){
 const lost=old.parts.filter(p=>p.link&&!next.some(q=>q.link===p.link));
 if(!lost.length)return '';
 const groups=partGroups(old),list=episodes(old.parsed);
 return '以下旧场次已删除或无法唯一匹配。原片场、动作和机位保留为独立片场，需手动关联。\n'+
  lost.map(p=>list[groups[old.parts.indexOf(p)]].label+' · '+p.head+'　'+(p.lines[0]||'').slice(0,36)).join('\n')+'\n继续分场？'
}
