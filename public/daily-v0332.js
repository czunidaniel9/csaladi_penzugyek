'use strict';
const financeDaily=(()=>{
 const norm=x=>String(x??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('hu').replace(/[^a-z0-9]+/g,' ').trim();
 function possibleDuplicate(rows,t){return rows.some(x=>x.id!==t.id&&x.date===t.date&&x.type===t.type&&x.amount===t.amount&&x.from===t.from&&x.to===t.to&&(norm(x.name)===norm(t.name)||norm(x.category)===norm(t.category)));}
 const money=typeof module!=='undefined'&&module.exports?require('./money-v03522.js'):financeMoney;
 function monthly(rows,month){const out={income:0n,expense:0n,save:0n,withdraw:0n};let count=0;for(const t of rows){if(t.status!=='paid'||!t.date.startsWith(month+'-')||!Object.hasOwn(out,t.type))continue;out[t.type]+=money.cents(t.amount);count++;}return {...Object.fromEntries(Object.entries(out).map(([k,v])=>[k,money.huf(v)])),count,net:money.huf(out.income-out.expense-out.save+out.withdraw)};}
 // Same stable id is acknowledged only if every ledger field matches. A collision stops the entire batch.
 function wholeHuf(raw,fractional=false){const s=String(raw??'').trim().replace(/[\u00a0\u202f\u2009]/g,' ');if(!/^(?:\d{1,13}|\d{1,3}(?: \d{3}){1,4})(?:[.,]\d{1,2})?$/.test(s))return null;const n=Number(s.replace(/ /g,'').replace(',','.'));return money.storable(n,{positive:true,allowFractional:fractional})?n:null;}
 function reconcile(rows,queue){for(const list of [rows,queue])if(new Set(list.map(t=>t.id)).size!==list.length||list.some(t=>typeof t.id!=='string'||!t.id))throw Error('Ismétlődő vagy hiányzó azonosító. A piszkozatok megmaradtak.');const map=new Map(rows.map(t=>[t.id,t])),pending=[];for(const t of queue){const prior=map.get(t.id);if(prior){if(['id','type','date','name','amount','status','fixed','category','note','from','to'].some(k=>prior[k]!==t[k]))throw Error('Azonosítóütközés. A piszkozatok megmaradtak.');}else pending.push(t);}return pending;}
 return {possibleDuplicate,monthly,reconcile,wholeHuf};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=financeDaily;
