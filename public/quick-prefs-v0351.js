'use strict';
// Device-local display preferences, isolated by account and workspace. No ledger writes.
const financeQuickPrefs=(()=>{
 const icons=['money','cart','fuel','food','sport','home','car','phone','health','shirt','other'];
 const norm=x=>String(x??'').trim().normalize('NFC');
 const key=(user,space)=>'finance-quick-v0351:'+JSON.stringify([String(user),String(space)]);
 const groups=[['variable','expense',false,'Változó kiadás'],['fixed','expense',true,'Fix kiadás'],['income','income',false,'Bevétel'],['saving','save',false,'Megtakarítás'],['saving','withdraw',false,'Kivét megtakarításból']];
 function choices(c){return groups.flatMap(([k,type,fixed,label])=>(Array.isArray(c?.[k])?c[k]:[]).filter(n=>typeof n==='string'&&n.trim()).map(category=>({type,fixed,category,label:label+' · '+category}))).concat({type:'transfer',fixed:false,category:'',label:'Átvezetés'});}
 const targetKey=t=>JSON.stringify([t.type,t.fixed,t.category]);
 function clean(rows,presets){if(!Array.isArray(rows)||rows.length>20)return null;const out=[],seen=new Set();for(const r of rows){if(!r||typeof r.id!=='string'||!r.id||r.id.length>100||seen.has(r.id)||!icons.includes(r.icon)||typeof r.name!=='string'||!norm(r.name)||norm(r.name).length>100||typeof r.enabled!=='boolean')return null;let target=null;if(r.target!=null){const t=r.target;if(!['expense','income','save','withdraw','transfer'].includes(t.type)||typeof t.fixed!=='boolean'||(t.fixed&&t.type!=='expense')||typeof t.category!=='string'||t.category.length>100||(t.type==='transfer'?t.category!=='':!norm(t.category)))return null;target={type:t.type,fixed:t.fixed,category:t.category};}else if(!presets.some(p=>p[0]===r.id))return null;seen.add(r.id);out.push({id:r.id,icon:r.icon,name:norm(r.name),enabled:r.enabled,target});}return out;}
 function defaults(presets,legacy){const valid=Array.isArray(legacy)?[...new Set(legacy.filter(x=>presets.some(p=>p[0]===x)))]:['cart','fuel','food','home','sport','money'];return [...valid,...presets.map(p=>p[0]).filter(id=>!valid.includes(id))].map(id=>({id,icon:id,name:presets.find(p=>p[0]===id)[1],enabled:valid.includes(id),target:null}));}
 return {icons,key,choices,targetKey,clean,defaults};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=financeQuickPrefs;
