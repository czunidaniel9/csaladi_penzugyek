'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(require.resolve('../public/'+f),'utf8'),plain=x=>JSON.parse(JSON.stringify(x));
const quick=vm.createContext({}),quickSrc=read('quick-v08.js');vm.runInContext(quickSrc.slice(0,quickSrc.indexOf('const normalized')),quick);const amount=vm.runInContext('parseAmount',quick);
const ledger=vm.createContext({normalized:s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()});
const importSrc=read('import-v09.js'),app=read('app-1.js');
vm.runInContext(read('money-v03522.js')+'\n'+app.split('function options(')[0]+'\nconst baseValidate=validate;\n'+importSrc.slice(0,importSrc.indexOf('function drawImport')),ledger);
const state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'-Számla',owner:'p',kind:'cash',opening:0}],transactions:[],categories:{fixed:[]}};ledger.state=state;
vm.runInContext("data=state;financeMoney.setRelease('0.35.22-minor');",ledger);
const tx=(id,n,name,o={})=>({id,type:'expense',date:'2026-12-01',name,amount:n,status:'paid',fixed:false,category:'Közlekedés',note:'',from:'a',to:null,...o});

test('Hungarian thousands groups are never booked as a thousandth of the amount',()=>{
 for(const fractional of [false,true])for(const x of ['12.000','12,000','250.000','1.500.000','12.500','10.000+5.000','500+12.000','12.000*3'])a.ok(Number.isNaN(amount(x,fractional)),x);
 a.equal(amount('12 000',true),12000);a.equal(amount('12000,50',true),12000.5);a.equal(amount('12,50',true),12.5);a.equal(amount('0,500*680',true),340);a.equal(amount('1,255*680',true),853.4);
 const E=require('../public/entry-v032.js');a.throws(()=>E.convert('HUF','12.000','1',true),/ezres/);a.throws(()=>E.convert('EUR','1.250','400',true),/ezres/);a.equal(E.convert('JPY','1 250','2.543',true).huf,3178.75);
});
test('number inputs of budgets, goals and assets refuse three decimals instead of shrinking the amount',()=>{
 const src=read('planning-v09.js').split('\n').find(x=>x.startsWith('const fieldAmount=')),c=vm.createContext({$:id=>({value:id})});const f=vm.runInContext(src+'fieldAmount',c);
 for(const x of ['250.000','250,000','','abc','1e3','12.345'])a.ok(Number.isNaN(f(x)),x);a.equal(f('250000'),250000);a.equal(f('250000.5'),250000.5);a.equal(f('-10,25'),-10.25);
 a.doesNotMatch(read('planning-v09.js')+read('insights-v016.js'),/Number\(\$\('(?:budget|goal|asset)Amount'\)\.value\)/);
});
test('both net worth figures count accounts, other assets and both debt registers once',()=>{
 const F=require('../public/final-v03530.js'),{insightWealth}=require('../public/insights-v016.js');
 const d={people:[{id:'p'},{id:'q'}],accounts:[{id:'a',owner:'p',kind:'cash',opening:1000000}],transactions:[],assets:[{id:'1',owner:'p',kind:'asset',amount:60000000},{id:'2',owner:'p',kind:'debt',amount:500000.5}],organizerV1:{debts:[{owner:'p',remaining:15000000}]}};
 for(const o of ['all','p'])a.equal(F.wealth(d,o,'2026-12-08').net,45499999.5);a.equal(insightWealth(d,'2026-12-08').net,45499999.5);a.equal(F.wealth(d,'q','2026-12-08').net,0);a.equal(insightWealth(d,'2026-12-08','q').net,0);
 a.equal(insightWealth({...d,organizerV1:{debts:'bad'}},'2026-12-08').debt,500000.5);
});
test('a stale editor cannot overwrite a row changed or deleted by another device',()=>{
 const script=app.slice(app.indexOf("$('txForm').onsubmit="),app.indexOf('let accountEditContext=null;'));
 for(const [now,saved] of [[{id:'t',amount:1000},true],[{id:'t',amount:9999},false],[null,false]]){
  const c=vm.createContext({now});vm.runInContext(`let wrote=false;const f={txForm:{},txDialog:{open:true,close(){}},txError:{},txType:{value:'transfer'},txDate:{value:'2026-12-08'},txName:{value:'x'},txAmount:{value:'1000'},txStatus:{value:'paid'},txNote:{value:''},txFrom:{value:'a'},txTo:{value:'b'},personFilter:{}};const $=id=>f[id],window={},navigator={onLine:true},canonical=x=>JSON.stringify(x);let busy=false,dirty=false,activeSpace='w',session={},mfaProof='p',mfaExpires=Date.now()+1e4,editing='t',editingBase='{"id":"t","amount":1000}',data={transactions:now?[now]:[]};const writable=()=>true,localSignedOut=()=>false,parseAmount=Number,dateOk=()=>true,categoriesForSave=()=>({}),validate=()=>{},validateCategories=()=>{},persist=()=>{wrote=true},setPeriodDate=()=>{},relevant=()=>true,selected=()=>'all',render=()=>{};${script};$('txForm').onsubmit({preventDefault(){}});globalThis.result={wrote,error:f.txError.textContent||''}`,c);
  a.equal(c.result.wrote,saved);a.equal(/másik eszköz/.test(c.result.error),!saved);
 }
});
test('CSV export uses the Hungarian decimal comma and re-imports names, accounts and notes unchanged',()=>{
 const rows=[tx('1',12.05,'-5% kupon'),tx('2',1234.5,'=1+1',{note:'-jegyzet',category:'+Egyedi'})];let out='';
 const c=vm.createContext({$:()=>null,period:()=>null,localDate:()=>'2026-12-08',acc:id=>state.accounts.find(x=>x.id===id),types:{expense:'Kiadás'},data:{transactions:rows},download:(n,s)=>{out=s;}});vm.runInContext(app.slice(app.indexOf('function csv('),app.indexOf('function monthMove(')),c);c.csv(true);
 a.match(out,/;"12,05";/);a.match(out,/;"1234,5";/);a.match(out,/"'=1\+1"/);
 const back=ledger.importBuild(ledger.parseCSV(out),'a','Egyéb');
 a.deepEqual(plain(back.map(r=>{const {id,...t}=r.t;return t;})),rows.map(({id,...t})=>t));
});
test('own export keeps separate purchases of equal price; unnamed repeats stay flagged',()=>{
 const items=[tx('1',500,'BKV jegy'),tx('2',500,'BKV jegy')],own=ledger.importBuild(ledger.parseImportJson(JSON.stringify({...state,transactions:items}),state.accounts),'a','Egyéb');a.deepEqual(plain(own.map(r=>r.include)),[true,true]);
 const csv=n=>ledger.importBuild([['Dátum','Megnevezés','Összeg'],['2026-12-01','Reggeli jegy','-500'],['2026-12-01',n,'-500']],'a','Egyéb').map(r=>r.include);a.deepEqual(plain(csv('Esti jegy')),[true,true]);a.deepEqual(plain(csv('Reggeli jegy')),[true,false]);
});
test('hidden amounts stay hidden inside notes, stored text is untouched',()=>{
 let hidden=true;const c=vm.createContext({document:{documentElement:{classList:{contains:()=>hidden}}}});vm.runInContext(app.split('\n').filter(x=>/^function (moneyPrivacy|privateText)\(/.test(x)).join('\n'),c);
 const s='Számlaszám: A-12 · Teljes számla: 92 841 Ft; saját rész: 41 273,50 Ft · [Deviza: 90.5 EUR; 1 EUR = 400.2 Ft; átszámítva: 36218 Ft] · HUF: 12 345 · 2026-12-08';
 const m=c.privateText(s);for(const n of ['92','841','41 273','90.5','400.2','36218','12 345'])a.ok(!m.includes(n),n);a.ok(m.includes('A-12')&&m.includes('2026-12-08'));hidden=false;a.equal(c.privateText(s),s);
 a.match(app,/esc\(privateText\(t\.note\)\)/);a.match(read('modern-v03525.js'),/add\('Megjegyzés',privateText\(t\.note\)\)/);a.match(read('gmail-v035.js'),/pre\.textContent=moneyPrivacy\(\)\?/);
});
test('a fractional Gmail payment event does not make the archive backup unverifiable',()=>{
 const c=vm.createContext({TextEncoder});vm.runInContext(read('gmail-store-v03513.js')+'\nglobalThis.S=financeGmailStore',c);const k='a'.repeat(64),s='b'.repeat(64),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const backup=n=>({format:'finance-gmail-archive',version:1,userId:'u',workspaceId:'w',createdAt:'2026-12-08T10:00:00Z',decisions:{revision:0,skipped:{},deferred:{}},documents:[],paymentEvents:[{sourceKey:s,id,createdAt:'2026-12-05T10:00:00Z',event:{version:1,transactionId:id,sourceKey:s,record:{invoiceKey:k,sourceKey:s,status:'paid',paidDate:'2026-12-05',amountExact:n}}}]});
 for(const n of [12345,12345.67,0.01])a.equal(c.S.verifyBackup(backup(n),'u','w').paymentEvents,1);for(const n of [1.234,0,-5,'5',1e13])a.throws(()=>c.S.verifyBackup(backup(n),'u','w'));
});
test('new budgets use the category the entry form really saves',()=>{
 a.match(read('planning-v09.js'),/\.map\(c=>financeCategories\.canonical\(c,'expense'\)\)/);a.match(read('assistant-v03528.js'),/if\(target!==old&&!planState\(\)\.budgets\.some\(b=>b\.category===old\)\)/);a.match(read('budget-v0354.js'),/category:savedCategory\(\)/);
});
test('storno and refund documents are never offered as a new expense; ordinary invoices are unaffected',()=>{
 for(const P of [require('../netlify/functions/lib/gmail-invoice.cjs')]){const p=(text,subject='Számla érkezett')=>P.parseInvoice({subject,sender:'Bolt <info@bolt.hu>',text,asOf:'2026-12-08'});
 for(const [t,s] of [['Sztornó számla\nVégösszeg: 12 000 Ft'],['Érvénytelenítő számla száma: 5\nVégösszeg: 12 000 Ft'],['Sikeres fizetés\nÖsszeg: 5 000 Ft\nVisszatérítés összege: 5 000 Ft'],['Tranzakció összege: 5 000 Ft','Visszatérítés a rendelésedről'],['Amount paid: 5 000 HUF','Refund receipt']]){const r=p(t,s);a.equal(r.creditDocument,true,t);a.equal(r.amount,null);a.notEqual(r.status,'paid');}
 const ok=p('Fizetendő összeg: HUF: 12 345\nA visszatérítés feltételeit az ÁSZF tartalmazza.\nSztornó számla az ügyfélszolgálaton kérhető.');a.equal(ok.creditDocument,false);a.equal(ok.amount,12345);}
 const body=s=>s.slice(s.indexOf('const creditDocument='),s.indexOf('const dueExplained='));a.equal(body(read('gmail-invoice-v035.js')),body(fs.readFileSync(require.resolve('../netlify/functions/lib/gmail-invoice.cjs'),'utf8')));
});
test('Excel binary decimals and two-digit years',()=>{
 a.match(importSrc,/\(t===null\|\|t==='n'\)&&v\.trim\(\)&&Number\.isFinite\(Number\(v\)\)\)v=String\(Number\(v\)\)/);a.equal(ledger.importAmount(String(Number('1234.0999999999999'))),1234.1);a.ok(Number.isNaN(ledger.importAmount(String(Number('1234.5600000000002')))));
 a.match(app,/t\.date<'1900-01-01'/);a.match(read('offline-drafts-v0332.js'),/t\.date<'1900-01-01'/);a.match(read('offline-page-v0333.js'),/d<'1900-01-01'/);
});
