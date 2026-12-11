'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});for(const f of ['gmail-invoice-v035.js','gmail-review-v03514.js'])vm.runInContext(fs.readFileSync(require.resolve('../public/'+f),'utf8'),context);const p=vm.runInContext('financeGmailInvoice',context),review=vm.runInContext('financeGmailReview',context),server=require('../netlify/functions/lib/gmail-invoice.cjs');
const plain=x=>JSON.parse(JSON.stringify(x));
for(const [name,parser] of [['browser',p],['server',server]])test(name+' One fractional share preserves exact source and remainder',()=>{a.deepEqual(plain(parser.ownShare(39547.56,10000.23)),{own:10000.23,other:29547.33});a.deepEqual(plain(parser.ownShare(.03,.01)),{own:.01,other:.02});for(const pair of [[1,.001],[1,1.01],[1.001,1],[1,-.01],[1,'0.01'],[0,0]])a.equal(parser.ownShare(...pair),null);});
const cats=[{category:'A',fixed:false},{category:'B',fixed:true}],r={status:'paid',paidDate:'2026-12-01',amountExact:100.01,paidAmount:100.01,dueAmount:0,items:[{category:'A',amount:60.02},{category:'B',amount:39.99}]};
test('fractional split requires capability, and every category and total must reconcile exactly',()=>{a.equal(review.splitPlan(r,cats,'2026-12-04'),null);a.deepEqual(plain(review.splitPlan(r,cats,'2026-12-04',true)),{groups:[{category:'A',fixed:false,amount:60.02},{category:'B',fixed:true,amount:39.99}],amount:100.01,date:'2026-12-01'});for(const edit of [{amountExact:100.02},{paidAmount:100},{items:[{category:'A',amount:60.020000001},{category:'B',amount:39.99}]},{items:[{category:'A',amount:60.01},{category:'B',amount:39.99}]},{incompleteSource:true}])a.equal(review.splitPlan({...r,...edit},cats,'2026-12-04',true),null);});
test('SQL split rejects sub-cent values, over-limit amounts, and compares exact total including null fallback',()=>{const sql=fs.readFileSync(require.resolve('../database/pending/03513-gmail-store-TEST-ONLY.sql'),'utf8');a.match(sql,/trunc\(\(u->>'amount'\)::numeric,2\)/);a.match(sql,/\(u->>'amount'\)::numeric>1000000000000/);a.match(sql,/sum\(\(u->>'amount'\)::numeric\).*nullif\(rec->'amountExact','null'::jsonb\)/);});

for(const [name,parser] of [['browser',p],['server',server]]) test(name+' explicitly labelled HUF total before colon is recognized without treating VAT table as total',()=>{
 const line='Fizetendő összesen HUF:        1 234,56';
 const x=parser.parseInvoice({subject:'Számla',text:line+'\nÁFA kulcs (%)    ÁFA alap (HUF)    Bruttó összesen (HUF)\nÖsszesen:   972,09  262,47  1 234,56'});
 a.equal(x.amountExact,1234.56);a.equal(x.amountAmbiguous,false);a.equal(x.status,'due');
 a.equal(parser.parseInvoice({subject:'Számla',text:line+'\nFizetendő összesen HUF: 1 234,57'}).amountExact,null);
 a.equal(parser.parseInvoice({subject:'Számla',text:'Fizetendő összesen EUR: 1 234,56'}).amountExact,null);
});
