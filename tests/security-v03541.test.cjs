'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
const cx=vm.createContext({});vm.runInContext(src('gmail-invoice-v035.js')+'\nglobalThis.parser=financeGmailInvoice;',cx);
const parsers={browser:cx.parser,server:require('../netlify/functions/lib/gmail-invoice.cjs')};
const N=199000,fill=(t,n=N)=>t.repeat(Math.ceil(n/t.length)).slice(0,n);
const hostile={spaces:'Számla a'+fill(' ')+'b',tabs:'Számla a'+fill('\t')+'b',nbsp:'Számla a'+fill(' ')+'b','space pairs':fill('a  '),'open tags':fill('<a '),'open style':fill('<style>'),'open script':fill('<script '),'media blocks':fill('@media x{'),'unclosed at-rule':fill('@media '),'one one one':fill('one '),'storno lines':fill('sztorno szamla '),'refund line':'visszaterites osszege:'+fill(' '),dots:'Végösszeg'+fill('.')+'x'};
for(const [name,p] of Object.entries(parsers))for(const [kind,text] of Object.entries(hostile))test('hostile mail body cannot freeze the app ('+name+', '+kind+')',()=>{const t=process.cpuUsage();p.parseInvoice({text,subject:'Számla',from:'x@example.com'});const ms=Object.values(process.cpuUsage(t)).reduce((x,y)=>x+y)/1000;a.ok(ms<2500,Math.round(ms)+' ms');});
function spaces(states){
 const s=src('app-2.js'),cut=(from,to)=>{const i=s.indexOf(from),j=s.indexOf(to,i);a.ok(i>=0&&j>i,from);return s.slice(i,j);};
 const c=vm.createContext({console,Object,String,Error});vm.runInContext("function validate(x){if(x==='bad')throw Error('Hibás név');return {categories:x};}function validateCategories(){}\n"+cut('function spaceState(w)','\n')+'\nglobalThis.spaceState=spaceState;',c);return states.map(x=>{try{c.spaceState({name:'Tér',state:x});return 'ok';}catch(e){return e.invalidSpace?e.message:'?';}});
}
test('an unreadable space is named and marked as skippable, a healthy one opens',()=>{const [bad,ok]=spaces(['bad','good']);a.match(bad,/„Tér” tér adatai hibásak.*Hibás név/);a.equal(ok,'ok');});
test('sign-in tries the next space only for invalid data, never for network or permission errors',()=>{const s=src('app-2.js');a.ok(s.includes('if(!e.invalidSpace)throw e;bad??=e;'));for(const f of ['history-v025.js','mobile-v023.js'])a.match(src(f),/role==='owner'\)throw e;skipped\+\+/);});
