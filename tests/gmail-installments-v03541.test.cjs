'use strict';
// A second installment of one invoice is a separate payment event: it must not be merged into, or hidden behind, the first.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',ctx);
const plain=x=>JSON.parse(JSON.stringify(x));
const head='Részletfizetési értesítő\nSzállító: Bútorház Kft.\nSzámlaszám: BH-2026-0042\nBruttó végösszeg: 90 000 Ft\n';
const mail={A:head+'Kifizetett összeg: 30 000 Ft\nFizetés dátuma: 2026.11.05.\nHátralék: 60 000 Ft',B:head+'Kifizetett összeg: 60 000 Ft\nFizetés dátuma: 2026.12.05.\nHátralék: 30 000 Ft',C:head+'Kifizetett összeg: 30 000 Ft\nFizetés dátuma: 2026.12.05.\nHátralék: 60 000 Ft'};
for(const [name,p] of [['browser',ctx.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
 const row=(k,sourceKey)=>({...p.parseInvoice({subject:'Részletfizetés',sender:'Bútorház <szamla@butorhaz.example>',text:mail[k],asOf:'2026-12-09'}),invoiceKey:'i'.repeat(64),sourceKey});
 test(name+' installments with a different amount or payment date stay separate review rows',()=>{
  const out=p.distinctPending([row('A','a'),row('B','b'),row('C','c')]);
  a.equal(out.length,3);a.deepEqual(plain(out.map(r=>[r.paidAmount,r.dueAmount,r.paidDate])),[[30000,60000,'2026-11-05'],[60000,30000,'2026-12-05'],[30000,60000,'2026-12-05']]);
  for(const r of out){a.equal(r.invoiceKey,'i'.repeat(64));a.equal(r.related,undefined);a.equal(r.amountAmbiguous,false);}
 });
 test(name+' the same payment reported twice is still one row (deduplicated)',()=>{
  const out=p.distinctPending([row('A','a'),row('A','a2')]);a.equal(out.length,1);a.equal(out[0].related.length,1);a.equal(out[0].paidAmount,30000);
  a.deepEqual(plain(p.paymentIdentity(row('A','x'))),plain(p.paymentIdentity(row('A','y'))));a.notDeepEqual(plain(p.paymentIdentity(row('A','x'))),plain(p.paymentIdentity(row('C','x'))));
 });
 test(name+' non-installment notices of one invoice keep the old merge behaviour',()=>{
  const one=p.parseInvoice({text:'Végösszeg: 1000 Ft'}),two=p.parseInvoice({text:'Végösszeg: 1000 Ft\nA fizetés sikeres.'});
  a.equal(p.paymentIdentity(one),null);a.equal(p.paymentIdentity(two),null);
  a.equal(p.distinctPending([{...one,invoiceKey:'x',sourceKey:'a'},{...two,invoiceKey:'x',sourceKey:'b'}]).length,1);
 });
}
