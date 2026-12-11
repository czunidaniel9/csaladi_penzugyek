'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../public/import-v09.js'),'utf8').split('function drawImport')[0];
const app=fs.readFileSync(require.resolve('../public/app-1.js'),'utf8').split('function options(')[0];
const money=fs.readFileSync(require.resolve('../public/money-v03522.js'),'utf8');
const plain=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const c=vm.createContext({normalized:s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()});
 vm.runInContext(money+'\n'+app+'\nconst baseValidate=validate;\n'+source,c);
 const accounts=[{id:'a',name:'Elsődleges',kind:'cash',owner:'p',opening:0},{id:'b',name:'Második',kind:'cash',owner:'p',opening:0},{id:'s',name:'Megtakarítás',kind:'savings',owner:'p',opening:0}];
 c.qa={version:1,people:[{id:'p',name:'QA'}],accounts,transactions:[],categories:{fixed:[]}};
 vm.runInContext("data=qa;financeMoney.setRelease('0.35.22-minor')",c);
 return {c,accounts,build:rows=>{c.rows=rows;return plain(vm.runInContext("importBuild(parseImportJson(JSON.stringify(rows),data.accounts),'a','Egyéb')",c));}};
}
const row=(over={})=>({category:'Példa kategória',remark:'',amount:'1\u00a0234',currency:'HUF',type:'Kiadás',account:'',date:'2025-03-05',pictures:[],...over});
test('MoneyManager grouped HUF amount and ISO date are exact; category and remark remain intact; missing name uses remark/category',()=>{
 const {build}=fixture();
 const rows=build([row(),row({type:'Bevétel',remark:'  Példa\n megjegyzés  ',amount:'12,34'}),row({remark:'X'.repeat(210),amount:'9'})]);
 a.equal(rows[0].t.date,'2025-03-05');a.equal(rows[0].t.amount,1234);a.equal(rows[0].t.type,'expense');a.equal(rows[0].t.category,'Példa kategória');a.equal(rows[0].t.name,'Példa kategória');a.equal(rows[0].t.note,'');a.equal(rows[0].t.from,'a');a.equal(rows[0].t.to,null);
 a.equal(rows[1].t.type,'income');a.equal(rows[1].t.amount,12.34);a.equal(rows[1].t.note,'  Példa\n megjegyzés  ');a.equal(rows[1].t.name,'Példa\n megjegyzés');a.equal(rows[1].t.to,'a');a.equal(rows[2].t.name,'Példa kategória');a.equal(rows[2].t.note,'X'.repeat(210));
});
test('MoneyManager nonempty accounts must resolve uniquely and never fall back; only empty account uses default',()=>{
 const f=fixture();
 const rows=f.build([row({account:'Második'}),row({account:' b ',type:'Bevétel'}),row({account:'  '}),row({account:'Ismeretlen'}),row({account:'Megtakarítás'})]);
 a.equal(rows[0].t.from,'b');a.equal(rows[1].t.to,'b');a.equal(rows[2].t.from,'a');a.match(rows[3].error,/Nem egyértelmű számla/);a.ok(rows[4].error);
 f.accounts.push({id:'other',name:'Második',kind:'cash',owner:'p',opening:0});
 a.match(f.build([row({account:'Második'})])[0].error,/Nem egyértelmű számla/);
});
test('MoneyManager duplicate occurrences are preserved in a first import and only matching ledger multiplicities are excluded on reimport',()=>{
 const f=fixture(),items=[row(),row(),row({category:'Másik kategória'}),row({remark:'Másik megjegyzés'})];
 const first=f.build(items);a.equal(first.length,4);a.equal(first.filter(x=>x.include).length,4);a.equal(first.filter(x=>x.duplicate).length,0);a.equal(first.filter(x=>x.sameFile).length,2);
 // Partial previous import: exactly one matching occurrence should be skipped.
 f.c.qa.transactions=[first[0].t];
 const partial=f.build(items);a.deepEqual(partial.map(x=>x.include),[false,true,true,true]);a.deepEqual(partial.map(x=>x.duplicate),[true,false,false,false]);
 f.c.qa.transactions=first.map(x=>x.t);
 const reimport=f.build(items);a.deepEqual(reimport.map(x=>x.include),[false,false,false,false]);
});
test('MoneyManager rejects malformed/ambiguous rows, foreign currency, invalid sign/status and unknown types rather than silently changing meaning',()=>{
 const {build}=fixture(),bad=[row({currency:'EUR'}),row({category:''}),row({type:'Átvezetés'}),row({date:'2025-02-30'}),row({amount:'12 34'}),row({amount:'-500',type:'Bevétel'}),row({remark:{}}),row({to:'b'}),row({amount:'0'}),row({pictures:'wrong'}),row({status:'planned'}),row({name:'Ambiguous title'})];
 for(const x of bad){const preview=build([row(),x]);a.ok(preview[0].t);a.ok(preview[1].error,JSON.stringify(x));}
 const attached=build([row({pictures:['synthetic-image-reference']})])[0];a.equal(attached.attachmentNotice,true);a.ok(attached.t);a.equal(Object.hasOwn(attached.t,'pictures'),false);
});
test('selected imported custom categories append without renaming prior chooser entries, with deduplication and overflow remaining historical',()=>{
 const f=fixture(),plan=vm.runInContext('planImportCategories',f.c);
 f.c.qa.categories={income:['Munkabér'],fixed:['Rezsi'],variable:['Régi'],saving:['Tartalék']};
 const before=plain(f.c.qa.categories),rows=f.build([row({category:'Új'}),row({category:'ÚJ'}),row({category:'új',type:'Bevétel'}),row({category:'REZSI'}),row({category:'Kihagyott'})]);rows[4].include=false;
 const p=plain(plan(f.c.qa,rows));a.deepEqual(p.categories,{income:['Munkabér','új'],fixed:['Rezsi'],variable:['Régi','Új'],saving:['Tartalék']});a.equal(p.added,2);a.equal(p.overflow,0);a.deepEqual(f.c.qa.categories,before);a.equal(rows[1].t.category,'ÚJ');
 f.c.qa.categories.variable=Array.from({length:100},(_,i)=>'R'+i);
 const full=plain(plan(f.c.qa,f.build([row({category:'Új'}),row({category:'Új'})])));a.equal(full.added,0);a.equal(full.overflow,1);a.equal(full.categories.variable.length,100);a.equal(f.c.qa.categories.variable.length,100);
});
test('custom categories are still editable on historical rows even when not added to a full chooser',()=>{
 const sample=fs.readFileSync(require.resolve('../public/app-1.js'),'utf8');
 const txFields=sample.slice(sample.indexOf('function txFields('),sample.indexOf('function openTx('));
 const nodes=new Map();const make=()=>({children:[],dataset:{},value:'',append(...x){this.children.push(...x)},replaceChildren(...x){this.children=[...x]}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};$('txType').value='expense';
 const c=vm.createContext({$,document:{createElement:make},data:{categories:{income:['Munkabér'],fixed:['Rezsi'],variable:Array.from({length:100},(_,i)=>'R'+i),saving:['Tartalék']},accounts:[{id:'a',kind:'cash'}]},options:()=>'',selected:()=> 'all',txSummary(){}});
 vm.runInContext(txFields+';txFields({category:"Történeti egyedi név",fixed:false,from:"a"})',c);
 const custom=$('txCategory').children.find(o=>o.value==='Történeti egyedi név');a.ok(custom);a.equal(custom.selected,true);a.equal(custom.dataset.fixed,'false');
});
test('edited or legitimately similar ledger rows are conservatively flagged, while exact allocations take priority over broad matches',()=>{
 const f=fixture(),source=row(),different=row({category:'Külön tétel'});
 const first=f.build([source,different]);
 f.c.qa.transactions=[{...first[0].t,name:'Szerkesztett',category:'Szerkesztett',note:'Szerkesztett',status:'planned'}];
 const edited=f.build([source])[0];a.equal(edited.duplicate,true);a.equal(edited.exactDuplicate,false);a.equal(edited.ambiguousDuplicate,true);a.equal(edited.include,false);
 // A distinct current transaction may legitimately have the same date/amount.
 f.c.qa.transactions=[first[1].t];
 const similar=f.build([source])[0];a.equal(similar.ambiguousDuplicate,true);a.equal(similar.include,false);
 // If both source occurrences are present in this file, the existing match
 // belongs to the exact row, not the earlier broad-match row.
 const priority=f.build([source,different]);a.deepEqual(priority.map(x=>x.include),[true,false]);a.equal(priority[0].ambiguousDuplicate,undefined);a.equal(priority[1].exactDuplicate,true);
});
test('mixed MoneyManager and ordinary JSON arrays are rejected explicitly, ordinary JSON still supported alone',()=>{
 const {build}=fixture(),ordinary={date:'2025-03-05',name:'Általános',type:'expense',amount:13,from:'a'};
 a.throws(()=>build([row(),ordinary]),/külön fájlban/);a.equal(build([ordinary])[0].t.name,'Általános');
});
