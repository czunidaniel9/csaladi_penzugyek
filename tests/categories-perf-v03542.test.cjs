'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../public/categories-v03528.js');
// Reference: the unmemoized originals, taken from the v0.35.41 source text.
const src=fs.readFileSync(path.join(__dirname,'../public/categories-v03528.js'),'utf8'),memo=[/ const normCache=new Map\(\),canonCache=new Map\(\);\n/,/ const norm=s=>\{const k=[^\n]*\n/,/ function canonical\(name,type\)\{const key=[^\n]*\n/];
for(const r of memo)if(!r.test(src))throw Error('memo line missing: '+r);
const ref=vm.runInNewContext(src.replace(memo[0],'').replace(memo[1]," const norm=s=>String(s??'').normalize('NFD').replace(/\\p{Diacritic}/gu,'').toLowerCase().trim();\n").replace(memo[2],'').replace('function canonicalRaw(','function canonical(')+'\n;financeCategories');
const names=['Autó tankolás','Tankolás','tankolas','  Cigaretta ','Fehérje','Edzés','Online rendelés','Egyéb megtakarítás','Szépség','',null,undefined,7,'Áram','Gáz','Víz','Ismeretlen ÁÉŐ'];
test('memoized canonical/norm return exactly what the original computed',()=>{for(const t of ['expense','income','saving'])for(const n of names){a.equal(C.canonical(n,t),ref.canonical(n,t),t+' '+n);a.equal(C.canonical(n,t),ref.canonical(n,t));}for(const n of names)a.equal(C.norm(n),ref.norm(n));});
test('entry screen work for 10 000 transactions stays fast',()=>{const cats=['Bevásárlás','Tankolás','Étel','Rezsi','Szépség','Edzés','Cigaretta','Oktatás'],rows=Array.from({length:10000},(_,i)=>({id:'t'+i,type:'expense',status:'paid',category:cats[i%8],date:'2026-'+String(1+i%12).padStart(2,'0')+'-01',fixed:i%3===0}));
 const all=[...new Set([...C.defaults.expense,...cats])],t=process.cpuUsage();for(let k=0;k<2;k++)for(const c of all)C.usual(rows,c,'expense');const ms=Object.values(process.cpuUsage(t)).reduce((x,y)=>x+y)/1000;
 a.ok(ms<400,Math.round(ms)+' ms');for(const c of all)a.equal(C.usual(rows,c,'expense'),ref.usual(rows,c,'expense'),c);});
