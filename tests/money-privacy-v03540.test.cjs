'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(require.resolve('../public/'+f),'utf8');
test('Privacy changes only displayed amounts, preserves exact formatting and missing values',()=>{
  let hidden=false;const c=vm.createContext({document:{documentElement:{classList:{contains:x=>x==='finance-privacy'&&hidden}}}});
  vm.runInContext(read('app-1.js').split('\n').filter(x=>/^function (formatLedgerMoney|moneyPrivacy|displayLedgerMoney)\(/.test(x)).join('\n'),c);
  a.equal(c.displayLedgerMoney(1234.56),'1 234,56 Ft');
  hidden=true;
  for(const n of [0,1234.56,-2500,1000000000])a.equal(c.displayLedgerMoney(n),'••• Ft');
  a.equal(c.displayLedgerMoney(NaN),'—');a.equal(c.formatLedgerMoney(1234.56),'1 234,56 Ft');
  hidden=false;a.equal(c.displayLedgerMoney(-2500),'−2 500 Ft'.replace('−','-'));
  delete c.document;a.equal(c.displayLedgerMoney(0),'0 Ft');
});
test('Privacy keeps content and user actions visible and never stores masked amounts in Gmail notes',()=>{
  const html=read('index.html'),css=read('layout-v033.css'),gmail=read('gmail-v035.js');
  a.doesNotMatch(html,/\.finance-privacy #content/);
  a.doesNotMatch(css,/\.finance-privacy.*filter:blur/);
  a.match(gmail,/Teljes számla: '\+formatLedgerMoney\(r.amountExact\?\?r.amount\)\+'; saját rész: '\+formatLedgerMoney\(share\)/);
  a.match(read('offline-page-v0333.js'),/finance-ui-v016.*privacy===true/);
});
