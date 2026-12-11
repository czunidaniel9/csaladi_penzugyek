'use strict';
// "Havi összevetés" unusual expenses: identical output to the original quadratic rule, fast enough for 10 000 rows.
const {test}=require('node:test'),a=require('node:assert/strict');
const A=require('../public/assistant-v03528.js'),C=require('../public/categories-v03528.js'),M=require('../public/money-v03522.js'),F=require('../public/forecast-v026.js');
// The v0.35.41 implementation, verbatim, as the reference.
function reference(rows,month){return rows.filter(t=>{if(t.type!=='expense'||t.status!=='paid'||!t.date.startsWith(month))return false;const prior=rows.filter(x=>x.type==='expense'&&x.status==='paid'&&x.date.slice(0,7)<month&&x.date.slice(0,7)>=F.addMonth(month,-3)&&C.canonical(x.category,x.type)===C.canonical(t.category,t.type)).map(x=>M.cents(x.amount)).sort((a,b)=>a>b?1:a<b?-1:0);return prior.length>=3&&M.cents(t.amount)>prior[Math.floor(prior.length/2)]*2n;});}
const random=seed=>()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const outcome=f=>{try{return {value:f()}}catch(e){return {error:e.message}}};
test('unusual() equals the reference rule on random data (order, identity, thresholds, aliases, year boundary)',()=>{
 const cats=['Étel','étel','ETEL ','Étterem','Bevásárlás','Bevasarlas','Egyéb kiadás','Kávé','Cigaretta','',undefined,'Tankolás','Konditerem','Sport'];
 const amounts=[1,99,100,100,101,199,200,200.5,201,250,399.99,400,401,1000,5000,0.01];
 for(let run=0;run<400;run++){const rnd=random(run+1),pick=xs=>xs[Math.floor(rnd()*xs.length)];
  const month=pick(['2026-01','2026-02','2026-03','2026-12','2027-01']);const months=[F.addMonth(month,-5),F.addMonth(month,-4),F.addMonth(month,-3),F.addMonth(month,-2),F.addMonth(month,-1),month,F.addMonth(month,1)];
  const rows=Array.from({length:Math.floor(rnd()*160)},(_,i)=>({id:'r'+i,type:pick(['expense','expense','expense','income','transfer']),status:pick(['paid','paid','paid','planned']),date:pick(months)+'-'+String(1+Math.floor(rnd()*28)).padStart(2,'0'),category:pick(cats),amount:rnd()<.5?pick(amounts):Math.round(rnd()*rnd()*3000)+1,name:'n'+i}));
  const got=outcome(()=>A.unusual(rows,month)),want=outcome(()=>reference(rows,month));
  a.deepEqual(got.error,want.error);if(want.value){a.equal(got.value.length,want.value.length);want.value.forEach((t,i)=>a.equal(got.value[i],t));}
 }
 const bad=[{id:'1',type:'expense',status:'paid',date:'2026-11-01',category:'Étel',amount:NaN},...['2026-10-01','2026-09-01','2026-12-01'].map((date,i)=>({id:'x'+i,type:'expense',status:'paid',date,category:'Étel',amount:100}))];
 a.deepEqual(outcome(()=>A.unusual(bad,'2026-12')),outcome(()=>reference(bad,'2026-12')));
});
test('unusual() with 10 000 transactions runs under 150 ms',()=>{
 const rnd=random(42),cats=['Étel','Bevásárlás','Tankolás','Rezsi','Szórakozás','Ruházat'];
 const rows=Array.from({length:10000},(_,i)=>({id:String(i),type:rnd()<.85?'expense':'income',status:rnd()<.9?'paid':'planned',date:(2024+Math.floor(i%36/12))+'-'+String(i%12+1).padStart(2,'0')+'-'+String(1+Math.floor(rnd()*28)).padStart(2,'0'),category:cats[Math.floor(rnd()*cats.length)],amount:Math.round(rnd()*rnd()*50000)+1,name:'x'+i}));
 A.unusual(rows.slice(0,50),'2026-12');let best=Infinity,result;for(let k=0;k<3;k++){const t=process.hrtime.bigint();result=A.unusual(rows,'2026-12');best=Math.min(best,Number(process.hrtime.bigint()-t)/1e6);}
 a.ok(result.length>0);a.ok(best<150,'unusual(10 000): '+best.toFixed(0)+' ms');
});
