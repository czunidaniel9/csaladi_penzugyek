'use strict';
// Read-only forecast, no network, no stored duplicate transactions.
(function(root){
 const money=typeof module!=='undefined'&&module.exports?require('./money-v03522.js'):financeMoney;
 const monthEnd=m=>{const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n,0)).toISOString().slice(0,10)};
 const addMonth=(m,k)=>{const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n-1+k,1)).toISOString().slice(0,7)};
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
 const key=t=>JSON.stringify([t.date,t.type,t.amount,t.from||null,t.to||null,norm(t.name)]);
 const candidate=(r,m)=>{const date=m+'-'+String(Math.min(r.day,+monthEnd(m).slice(-2))).padStart(2,'0');return date<r.start?null:{...r.template,id:'r-'+r.id+'-'+m,date,status:'planned',source:'Ismétlődés'};};
 function due(d,today,end){
  const first=today.slice(0,7),last=end.slice(0,7),actual=d.transactions,actualIds=new Set(actual.map(t=>t.id)),claimed=new Set(),candidates=[];
  for(let m=first;m<=last;m=addMonth(m,1))for(const r of d.planning?.rules||[]){const c=candidate(r,m);if(c&&c.date<=end)candidates.push(c);}
  // Match exact generated IDs first; each recorded transaction may satisfy only one rule.
  for(const c of candidates)if(actualIds.has(c.id))claimed.add(c.id);
  const byKey=new Map();for(const t of actual){if(claimed.has(t.id))continue;const k=key(t);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(t.id);}
  const pending=[],matched=[];for(const c of candidates){if(actualIds.has(c.id))continue;const pool=byKey.get(key(c));if(pool?.length){matched.push({candidateId:c.id,transactionId:pool.pop()});continue;}pending.push(c);}
  const rows=[...actual.filter(t=>t.status==='planned'&&t.date<=end).map(t=>({...t,source:'Rögzített'})),...pending];
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));return {rows,matched};
 }
 function forecast(d,today,owner='all',months=3){
  if(!Number.isInteger(months)||months<1||months>12||!/^\d{4}-\d{2}-\d{2}$/.test(today)||!Number.isFinite(Date.parse(today+'T00:00:00Z'))||new Date(today+'T00:00:00Z').toISOString().slice(0,10)!==today)throw Error('Érvénytelen előrejelzési időszak.');
  const first=today.slice(0,7),end=monthEnd(addMonth(first,months-1)),cash=new Set(d.accounts.filter(a=>a.kind==='cash'&&(owner==='all'||a.owner===owner)).map(a=>a.id)),move=t=>(cash.has(t.to)?money.cents(t.amount):0n)-(cash.has(t.from)?money.cents(t.amount):0n);
  let current=d.accounts.filter(a=>cash.has(a.id)).reduce((s,a)=>s+money.cents(a.opening),0n);for(const t of d.transactions)if(t.status==='paid'&&t.date<=today)current+=move(t);
  const scheduled=due(d,today,end),events=[...scheduled.rows,...d.transactions.filter(t=>t.status==='paid'&&t.date>today&&t.date<=end)];
  const periods=[];let running=current;
  for(let i=0;i<months;i++){
   const month=addMonth(first,i),until=monthEnd(month),from=month+'-01';let incoming=0n,outgoing=0n,overdue=0n,lowest=running,byDay=new Map();
   for(const t of events){if(t.date>until||(i>0&&t.date<from))continue;const delta=move(t);if(!delta)continue;const date=i===0&&t.date<today?today:t.date;if(delta>0)incoming+=delta;else{outgoing-=delta;if(i===0&&t.date<today)overdue-=delta;}byDay.set(date,(byDay.get(date)||0n)+delta);}
   for(const [,delta] of [...byDay].sort(([a],[b])=>a.localeCompare(b))){running+=delta;lowest=lowest<running?lowest:running;}
   const opening=running-incoming+outgoing;periods.push({month,...Object.fromEntries(Object.entries({opening,incoming,outgoing,overdue,projected:running,lowest,withoutIncome:opening-outgoing}).map(([k,v])=>[k,money.huf(v)]))});
  }
  return {current:money.huf(current),periods,estimatedMatches:scheduled.matched.length};
 }
 const api={forecast,due,monthEnd,addMonth};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.financeForecast=api;
})(globalThis);
