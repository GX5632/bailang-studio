import {matchParts,intactEpisodes} from './part-match.js';
import {identifyPart} from './cuts.js';
import {esc} from './desk.js';
export function mergeBreakdown(result,old){
 if(old.writerNotes!==undefined)result.writerNotes=old.writerNotes;
 if(old.previousSource!==undefined)result.previousSource=old.previousSource;
 const pairs=matchParts(result,old);
 for(const part of result.parts){
  const previous=pairs.get(part);
  if(!previous)continue;
  if(previous.edited){
   part.edited=[...previous.edited];
   if(previous.edited.includes('body')&&previous.info?.body)part.info.body=previous.info.body;
   for(const k of ['people','props','space','place','when'])if(previous.edited.includes(k))part[k]=previous[k]
  }
  const from=part.lineIds.slice(),drafts=part.drafts;
  identifyPart(part,previous);
  if(previous.link){
   part.link=previous.link;part.bindings=previous.bindings.filter(b=>part[b.type].includes(b.name));
   part.info.proposal=drafts.map((s,i)=>`${i+1}　${s.name} · ${s.framing} · ${s.mm} mm · ${s.sec} 秒\n${s.description}\n${s.intention}\n${s.dialogue}`).join('\n\n');
   delete part.drafts
  }else{
   part.drafts=drafts;
   for(const s of drafts){
    s.refs=s.refs.map(id=>part.lineIds[from.indexOf(id)]);s.beatId=s.refs[0]
   }
  }
 }
 result.parts=intactEpisodes(result,old);
 return result
}
export function directorNotes(p,report){
 const v=p.info;if(!v)return '';
 return `<div data-reading="notes">
 <div class="directionGrid">${[['本场目标',v.goal],['局面变化',v.turn],['站位与视线',v.blocking],['接戏',v.continuity]].map(([title,s])=>`<section><b>${title}</b><p>${esc(s)}</p></section>`).join('')}</div>
 <details><summary>出场资产　${v.assets.length}</summary>${v.assets.map(a=>`<p><b>${esc(a.name)}${a.voiceOnly?' · 仅声音':''}</b>　${esc(a.detail)}</p>`).join('')}</details>
 ${v.proposal?`<details><summary>分镜建议 · 已保留原片场机位</summary><p>${esc(v.proposal)}</p></details>`:''}
 <details><summary>全剧复核意见　${(report?.match(/待核对 ·/g)||[]).length} 项待核对</summary><p>${esc(report)}</p></details>
 </div>`
}

export function screenplayText(project,order){
 const {brief,parts,report,parsed}=project.story;
 const sections=[project.name,'故事设定',brief.idea,brief.synopsis,brief.hook,'分集大纲',brief.outline];
 for(const [i,p] of parts.entries()){
  const scene=project.scenes.find(s=>s.uid&&s.uid===p.link);
  const shots=scene?order(scene).map(j=>scene.shots[j]):p.drafts||[];
  const v=p.info;
  sections.push(`${v.episode}　场 ${i+1}　${p.place}　${p.space}　${p.when}`,
   ['角色　'+(p.people.join('、')||'无'),'道具　'+(p.props.join('、')||'无'),...v.assets.filter(a=>p[a.type].includes(a.name)).map(a=>a.name+(a.voiceOnly?'（仅声音）':'')+'　'+a.detail)].join('\n'),
   '拍摄正文\n'+v.body,['目标　'+v.goal,'变化　'+v.turn,'站位　'+v.blocking,'接戏　'+v.continuity].join('\n'),
   '分镜剧本　·　'+(scene?'已关联 '+scene.name:'待关联片场'));
  shots.forEach((s,j)=>sections.push([`${j+1}　${s.name}　${s.framing||''}　${s.mm} mm　${s.sec} 秒　${s.target||''}`,s.description||s.beat,s.intention,s.dialogue,s.note].filter(Boolean).join('\n')));
  if(v.proposal)sections.push('备选方案\n'+v.proposal)
 }
 sections.push('拆解时复核意见',report,'拆解时原稿',parsed);
 return sections.filter(Boolean).join('\n\n')
}
