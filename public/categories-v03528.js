'use strict';
// A display taxonomy: historical categories and amounts are never rewritten.
const financeCategories=(()=>{
 // Memoized: the entry screen asks for the same few names once per category for every transaction (10 000 entries: 1.6 s -> ms).
 const normCache=new Map(),canonCache=new Map();
 const norm=s=>{const k=String(s??'');let v=normCache.get(k);if(v===undefined){v=k.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();if(normCache.size>20000)normCache.clear();normCache.set(k,v);}return v;};
 const defaults={
  expense:'Bevásárlás|Cigaretta|Tankolás|Rezsi|Telefon|Ruházat|Étel|Konditerem|Sport|Szépség|Járművek|Biztosítások|Egészség|Család|Oktatás|Könyvelő|Pszichológus|Háziállatok|Szórakozás|Alkohol|Szociális|Elektronika|Közlekedés|Utazás|Javítások|Lakás|Otthon|Ajándékok|Adományok|Hitelek|Előfizetések|Egyéb'.split('|'),
  income:'Főállás|Mellékállás|Jutalék|Bónusz|Eladás|Fundamenta|Befektetési hozam|Ajándék|Egyéb bevétel'.split('|'),
  saving:'Befektetés|Unokáknak|Félretenni|Vésztartalék|Nyugdíj|Lakáscél|Utazás|Egyéb'.split('|')
 };
 const aliasGroups={
  'Tankolás':['Autó tankolás','Motor tankolás','Üzemanyag'],
  'Rezsi':['Gáz','Víz','Áram','Villany','Villanyszámla','Gázszámla','Vízszámla','Közös költség','Fűtés','Csatorna','Szemétdíj'],
  'Telefon':['Telefonszámla','Internet'],
  'Ruházat':['Ruha vásárlás'], 'Étel':['Étterem','Étkezés'],
  'Járművek':['Autó szervíz','Motor szervíz','Autó szerviz','Motor szerviz'],
  'Biztosítások':['Autó biztosítás','Motor biztosítás','Biztosítás'],
  'Hitelek':['Hitel törlesztés'],'Adományok':['Adakozás'],
  'Előfizetések':['Netflix','HBO','Disney'],'Egyéb':['Egyéb kiadás','Egyéb fix kiadás'],
  'Család':['Ariára','Mátéra'],'Javítások':['Ház felújítás'],'Lakás':['Lakbér']
 };
 const fixedDefault=new Set(['Rezsi','Telefon','Konditerem','Biztosítások','Hitelek','Előfizetések']);
 const icons=['cart','cigarette','fuel','home','phone','shirt','food','gym','sport','beauty','car','shield','health','family','book','money','mind','pet','music','drink','heart','device','bus','plane','repair','gift','wallet','other'];
 function canonical(name,type){const key=type+'\u0000'+String(name??'');if(canonCache.has(key))return canonCache.get(key);const v=canonicalRaw(name,type);if(canonCache.size>20000)canonCache.clear();canonCache.set(key,v);return v;}
 function canonicalRaw(name,type){const n=norm(name);const list=defaults[type]||[];const exact=list.find(x=>norm(x)===n);if(exact)return exact;if(type==='expense')for(const [target,aliases] of Object.entries(aliasGroups))if(aliases.some(a=>norm(a)===n))return target;if(type==='saving'&&n==='egyeb megtakaritas')return 'Egyéb';return String(name??'').trim();}
 function names(c,type){return [...new Set([...defaults[type],...(type==='expense'?[...(c.variable||[]),...(c.fixed||[])]:c[type]||[]).map(n=>canonical(n,type))])];}
 function clean(rows){if(!Array.isArray(rows)||rows.length>300)return [];const used=new Set();return rows.flatMap(r=>{if(!r||typeof r.category!=='string'||!r.category.trim()||r.category.length>100||used.has(norm(r.category))||typeof r.label!=='string'||!r.label.trim()||r.label.length>100||typeof r.hidden!=='boolean'||typeof r.favorite!=='boolean'||(r.icon!==''&&!icons.includes(r.icon)))return [];used.add(norm(r.category));return [{category:r.category,label:r.label.trim(),hidden:r.hidden,favorite:r.favorite,icon:r.icon,...(/^#[0-9a-f]{6}$/i.test(r.color||'')?{color:r.color.toLowerCase()}:{})}];});}
 function tiles(c,type,prefs=[],favorites=[]){const all=names(c,type);const overrides=clean(prefs);const existing=new Map(all.map(n=>[norm(n),n]));for(const r of overrides)if(!existing.has(norm(r.category)))existing.set(norm(r.category),r.category);const order=[...overrides.map(r=>existing.get(norm(r.category))),...all.filter(n=>!overrides.some(r=>norm(r.category)===norm(n)))];return order.map(category=>{const p=overrides.find(r=>norm(r.category)===norm(category));const fav=favorites.find(f=>[f.target?.category,...(f.aliases||[]),f.name].some(a=>a&&norm(canonical(a,type))===norm(category)));return p||{category,label:category,hidden:type==='expense'&&category==='Online rendelés'&&!fav,favorite:!!fav,icon:''};});}
 function ranked(rows){return rows.filter(r=>!r.hidden).slice().sort((a,b)=>Number(b.favorite)-Number(a.favorite));}
 function usual(rows,category,type){if(type!=='expense')return false;const last=rows.filter(t=>t.type===type&&t.status==='paid'&&canonical(t.category,type)===category).slice().reverse().sort((a,b)=>b.date.localeCompare(a.date))[0];return last?!!last.fixed:fixedDefault.has(category);}
 function suggestions(rows,category,type,owner,accounts){const accountIds=new Set(accounts.filter(a=>owner==='all'||a.owner===owner).map(a=>a.id));return rows.filter(t=>t.type===type&&t.status==='paid'&&canonical(t.category,type)===category&&(accountIds.has(t.from)||accountIds.has(t.to))).slice().reverse().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);}
 function newDefaults(){return {income:[...defaults.income],fixed:defaults.expense.filter(c=>fixedDefault.has(c)),variable:defaults.expense.filter(c=>!fixedDefault.has(c)),saving:[...defaults.saving]};}
 function budgetMatches(category,t){return t.type==='expense'&&(category===canonical(category,'expense')?canonical(t.category,'expense')===category:t.category===category);}
 // Keep calculations exact in cents. The caller supplies period- and person-filtered rows.
 function distribution(rows,type){
  const money=typeof module!=='undefined'&&module.exports?require('./money-v03522.js'):financeMoney;
  if(type!=='expense'&&type!=='income')throw Error('Érvénytelen elemzéstípus.');
  const groups=new Map();let total=0n;
  for(const t of rows){
   if(t.status!=='paid'||t.type!==type)continue;
   const amount=money.cents(t.amount);
   const name=canonical(t.category,type)||(type==='income'?'Egyéb bevétel':'Egyéb');
   if(!groups.has(name))groups.set(name,{name,items:[],sum:0n});
   const group=groups.get(name);group.items.push(t);group.sum+=amount;total+=amount;
  }
  return {total,groups:[...groups.values()].filter(g=>g.sum>0n).sort((a,b)=>a.sum===b.sum?a.name.localeCompare(b.name,'hu'):a.sum>b.sum?-1:1)};
 }
 function shareLabel(amount,total){
  if(total<=0n||amount<=0n)return '0%';
  if(amount===total)return '100%';
  const tenths=(amount*1000n+total/2n)/total;
  if(tenths===0n)return '<0,1%';
  if(tenths>=1000n)return '>99,9%';
  return (Number(tenths)/10).toLocaleString('hu-HU',{maximumFractionDigits:1})+'%';
 }
 function optionsFor(c,type,category,fixed){const key=type==='expense'?(fixed?'fixed':'variable'):type;return (c[key]||[]).find(n=>norm(n)===norm(category))||category;}
 return {defaults,icons,norm,canonical,tiles,ranked,usual,suggestions,optionsFor,clean,budgetMatches,newDefaults,distribution,shareLabel};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=financeCategories;
