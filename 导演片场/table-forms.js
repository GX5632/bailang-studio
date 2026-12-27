// Local, dimensioned stand-ins. They never enter library search or replace a real model.
export const forms={
 sheet:['纸片',[.22,.006,.16]],folio:['册页',[.18,.035,.25]],cloth:['折叠织物',[.24,.035,.17]],
 vessel:['敞口容器',[.22,.1,.22]],bottle:['瓶状物',[.09,.24,.09]],rod:['细长件',[.22,.018,.018]],
 block:['小盒',[.15,.075,.11]],sign:['立牌',[.21,.16,.075]]
};
export const formRows=Object.entries(forms).map(([shape,[name,size]])=>({
 id:'builtin_form_'+shape,kind:'form_'+shape,placement:{allowed:['table']},name,size,category:'prop',proxy:true
}));
export const tableForm=shape=>formRows.find(r=>r.kind==='form_'+shape);
export const proxyKind=kind=>typeof kind==='string'&&kind.startsWith('form_')&&Object.hasOwn(forms,kind.slice(5));
export const formOf=o=>proxyKind(o.kind)?tableForm(o.kind.slice(5)):null;
export const formNames=Object.keys(forms).join('|');
// Assign a small physical tally per repeated silhouette, preserving it on reload.
export function distinguishForms(s,roles=new Map()){
 for(const o of Object.values(s.items)){
  if(o.hide||!proxyKind(o.kind)||!o.formIndex)continue;
  if(!roles.has(o.kind))roles.set(o.kind,new Map());
  roles.get(o.kind).set(o.name,o.formIndex)
 }
 for(const o of Object.values(s.items)){
  if(o.hide||!proxyKind(o.kind)||o.formIndex)continue;
  if(!roles.has(o.kind))roles.set(o.kind,new Map());
  const group=roles.get(o.kind);
  if(!group.has(o.name)){
   const used=new Set(group.values());
   let n=1;while(used.has(n))n++;
   group.set(o.name,n)
  }
  if(group.get(o.name)<=50)o.formIndex=group.get(o.name)
 }
}
