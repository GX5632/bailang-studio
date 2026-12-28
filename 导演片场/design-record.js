/** Only deliberate overrides are durable. Requirements are derived from the
 * current script, so deleting a line cannot leave an inferred route behind. */
export const placeFields={
 space:['内','外','内外'],purpose:64,period:40,region:48,condition:64,traffic:64,
 areas:260,connections:320,door:['left','right'],window:['yes','no']
};
export const castFields={kind:['a','b'],height:[55,260],age:[0,120]};
export function readDesign(kind,obj){
 const fields=kind==='place'?placeFields:kind==='people'?castFields:null;
 const fail=()=>{throw Error('地点方案或人物尺度无效，请检查剧目文件')};
 if(!fields||!obj||Array.isArray(obj)||typeof obj!=='object')fail();
 const out={};
 for(const [k,v] of Object.entries(obj)){
  if(!Object.hasOwn(fields,k))fail();
  const spec=fields[k];
  if(typeof spec==='number'){
   if(typeof v!=='string'||!v.trim()||v.length>spec||/[\x00-\x1f]/.test(v))fail()
  }else if(typeof spec[0]==='number'){
   if(!Number.isInteger(v)||v<spec[0]||v>spec[1])fail()
  }else if(!spec.includes(v))fail();
  out[k]=v
 }
 return out
}
// Optional model observations are anchored to the actual evidence line.
// A malformed suggestion must not fail the entire breakdown.
export function readObservations(rows,lines){
 if(!Array.isArray(rows))return [];
 const out=[];
 for(const row of rows.slice(0,32)){
  const {line,field,value,quote}=row||{};
  if(!Number.isInteger(line)||typeof quote!=='string'||!quote.trim()||quote.length>160||!lines[line-1]?.includes(quote))continue;
  if(!['purpose','period','region','condition','traffic','areas','connections','route','sight'].includes(field))continue;
  if(typeof value!=='string'||!value.trim()||value.length>96||/[\x00-\x1f]/.test(value))continue;
  out.push({field,line,quote,value:value.trim()})
 }
 return out
}
