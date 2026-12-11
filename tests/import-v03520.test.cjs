'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../public/import-v09.js'),'utf8');const ctx=vm.createContext({normalized:s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim(),dateOk:s=>/^\d{4}-\d{2}-\d{2}$/.test(s),acc:()=>({id:'a',kind:'cash'}),data:{accounts:[{id:'a',name:'Számla'}],transactions:[],categories:{fixed:[]}},types:{expense:'Kiadás',income:'Bevétel',transfer:'Átvezetés'},uid:()=> 't',baseValidate:()=>{},fixedCats:[]});vm.runInContext(src.slice(0,src.indexOf('function drawImport')),ctx);const build=vm.runInContext('importBuild',ctx),csv=vm.runInContext('parseCSV',ctx);
test('CSV delimiter detection disregards punctuation inside quoted fields',()=>{a.deepEqual(JSON.parse(JSON.stringify(csv('"Dátum";"Megnevezés, foo, bar, baz";"Összeg"\n2026-12-01;Teszt;123'))),[['Dátum','Megnevezés, foo, bar, baz','Összeg'],['2026-12-01','Teszt','123']]);});
test('negative explicitly declared income is not turned into positive income',()=>{const r=build([['Dátum','Megnevezés','Összeg','Típus'],['2026-12-01','Teszt','-100','Bevétel']],'a','Egyéb');a.ok(r[0].error);});
test('unrecognized fixed flag is not silently treated as variable',()=>{const r=build([['Dátum','Megnevezés','Összeg','Típus','Fix'],['2026-12-01','Teszt','100','Kiadás','maybe']],'a','Egyéb');a.ok(r[0].error);});
test('explicit positive expenses and negative expenses are valid import conventions',()=>{for(const n of ['100','-100']){const r=build([['Dátum','Megnevezés','Összeg','Típus','Fix'],['2026-12-01','Teszt',n,'Kiadás','Nem']],'a','Egyéb');a.equal(r[0].t.amount,100);a.equal(r[0].t.fixed,false);}});

const jsonCtx=vm.createContext({normalized:s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()});
const moneySrc=fs.readFileSync(require.resolve('../public/money-v03522.js'),'utf8');
const appSrc=fs.readFileSync(require.resolve('../public/app-1.js'),'utf8').split('function options(')[0];
vm.runInContext(moneySrc+'\n'+appSrc+'\nconst baseValidate=validate;\n'+src.slice(0,src.indexOf('function drawImport')),jsonCtx);
const jsonAccounts=[{id:'a',name:'Számla',owner:'p',kind:'cash',opening:0},{id:'b',name:'Tartalék',owner:'p',kind:'cash',opening:0},{id:'s',name:'Megtakarítás',owner:'p',kind:'savings',opening:0}];
const jsonData={version:1,people:[{id:'p',name:'Teszt'}],accounts:jsonAccounts,transactions:[],categories:{fixed:['Rezsi']}};
jsonCtx.testData=jsonData;
vm.runInContext("data=testData;financeMoney.setRelease('0.35.22-minor')",jsonCtx);
const parseJson=vm.runInContext('parseImportJson',jsonCtx),jsonBuild=vm.runInContext('importBuild',jsonCtx);
const parseBuild=v=>jsonBuild(parseJson(JSON.stringify(v),jsonAccounts),'a','Egyéb');
const jsonTx={id:'original',date:'2026-12-01',name:'Nametest',type:'expense',amount:123.45,category:'Rezsi',fixed:true,status:'planned',note:'  Teszt\n',from:'a',to:null};
test('JSON list preserves exact minor units, explicit type, status, category, fixed, note, account direction and duplicate choices',()=>{
 const rows=parseBuild([jsonTx,{...jsonTx,id:'different'},{...jsonTx,name:'Transfer',type:'transfer',amount:5,fixed:false,from:'a',to:'b',category:''}]);
 a.equal(rows[0].t.amount,123.45);a.equal(rows[0].t.status,'planned');a.equal(rows[0].t.fixed,true);a.equal(rows[0].t.note,'  Teszt\n');a.equal(rows[0].t.from,'a');a.notEqual(rows[0].t.id,'original');
 a.equal(rows[1].duplicate,true);a.equal(rows[1].include,false);a.equal(rows[2].t.type,'transfer');a.equal(rows[2].t.category,'');a.equal(rows[2].t.from,'a');a.equal(rows[2].t.to,'b');a.deepEqual(jsonData.transactions,[]);
});
test('JSON ordinary exports map source account IDs by unique matching name and kind, never replace metadata or IDs',()=>{
 const backup={version:1,accounts:[{id:'old',name:'Számla',kind:'cash',opening:99}],people:[{id:'someone',name:'Not current'}],transactions:[{...jsonTx,from:'old'}]};
 a.equal(parseBuild(backup)[0].t.from,'a');a.equal(jsonData.accounts[0].opening,0);
 for(const modified of [{...backup,accounts:[{id:'old',name:'Not present',kind:'cash'}]},{...backup,accounts:[{id:'old',name:'Számla',kind:'savings'}]},{...backup,transactions:[{...jsonTx,from:'missing'}]}])a.ok(parseBuild(modified)[0].error);
 a.throws(()=>parseBuild({...backup,accounts:[backup.accounts[0],backup.accounts[0]]}),/ismétlődő JSON számla/);
});
test('JSON rejects duplicate keys, backup envelopes, imprecise numeric literals, wrong field types and aliases rather than changing meaning',()=>{
 a.throws(()=>parseJson('[{"amount":1,"amount":2}]',jsonAccounts),/Ismétlődő JSON mező/);
 a.throws(()=>parseJson('[{"amount":1,"am\\u006funt":2}]',jsonAccounts),/Ismétlődő JSON mező/);
 a.throws(()=>parseJson('[{"amount":100.00000000000000001}]',jsonAccounts),/Pontatlan/);
 a.throws(()=>parseJson('[{"amount":1e2}]',jsonAccounts),/Pontatlan/);
 a.throws(()=>parseBuild({format:'encrypted',ciphertext:'fake'}),/mentés visszaállítását/);
 for(const x of [{...jsonTx,amount:true},{...jsonTx,date:{}},{...jsonTx,name:null},{...jsonTx,'Összeg':99},{...jsonTx,type:'income',amount:-100,from:null,to:'a'},{...jsonTx,type:'transfer',amount:-5,from:'a',to:'b'},{...jsonTx,status:'not-a-status'},{...jsonTx,from:'missing'},{...jsonTx,currency:'EUR'}])a.ok(parseBuild([x])[0].error,JSON.stringify(x));
});

function importUiFixture(){
 const nodes=new Map();
 const make=()=>({children:[],listeners:{},textContent:'',value:'a',files:[],open:false,append(...xs){this.children.push(...xs)},replaceChildren(...xs){this.children=[...xs]},addEventListener(n,fn){this.listeners[n]=fn},reset(){},showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)};
 const saves=[];let seq=0;
 const c=vm.createContext({$,normalized:s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim(),dateOk:s=>/^\d{4}-\d{2}-\d{2}$/.test(s),acc:id=>jsonAccounts.find(x=>x.id===id),data:structuredClone(jsonData),types:{expense:'Kiadás',income:'Bevétel',transfer:'Átvezetés'},uid:()=> 'new'+(++seq),baseValidate:()=>{},validate:d=>d,fixedCats:['Rezsi'],session:{user:{id:'u'}},authGeneration:1,activeSpace:'space',revision:2,spaceMeta:{name:'Teszt'},writable:()=>true,busy:false,dirty:false,mfaProof:'proof',mfaExpires:Date.now()+600000,options:()=>'',variableCats:['Egyéb kiadás'],esc:s=>s,document:{createElement:make},fmt:s=>String(s),TextDecoder,render(){},view:'overview',confirm:()=>true,persist:()=>{saves.push(c.data)}});
 vm.runInContext(src,c);return {c,$,saves,open:()=>vm.runInContext('openImport()',c)};
}
const fileBuffer=()=>new Uint8Array(Buffer.from(JSON.stringify([{...jsonTx,amount:123}]))).buffer;
test('JSON preview and commit are invalidated across session, revision or space changes; delayed reads never render another context',async()=>{
 const f=importUiFixture(),{c,$,saves}=f;f.open();
 let resolve;const wait=new Promise(r=>resolve=r);
 $('importFile').files=[{name:'test.json',size:100,arrayBuffer:()=>wait}];const reading=$('importRead').onclick();
 c.activeSpace='another-space';resolve(fileBuffer());await reading;a.equal($('importCommit').disabled,true);a.equal($('importPreview').children.length,0);
 $('importDialog').close();c.activeSpace='space';f.open();$('importFile').files=[{name:'test.json',size:100,arrayBuffer:async()=>fileBuffer()}];await $('importRead').onclick();
 a.equal($('importCommit').disabled,false);c.authGeneration++;$('importForm').onsubmit({preventDefault(){}});a.equal(saves.length,0);
 $('importDialog').close();f.open();await $('importRead').onclick();c.revision++;$('importForm').onsubmit({preventDefault(){}});a.equal(saves.length,0);
});
test('JSON import commits only explicitly selected validated new rows once, preserves account state and resets selection on close',async()=>{
 const f=importUiFixture(),{c,$,saves}=f;f.open();$('importFile').files=[{name:'test.json',size:100,arrayBuffer:async()=>fileBuffer()}];await $('importRead').onclick();
 $('importForm').onsubmit({preventDefault(){}});a.equal(saves.length,1);a.equal(c.data.transactions.length,1);a.equal(c.data.transactions[0].amount,123);a.deepEqual(c.data.accounts,jsonAccounts);a.equal($('importDialog').open,false);a.equal($('importCommit').disabled,true);
 $('importForm').onsubmit({preventDefault(){}});a.equal(saves.length,1);
});
