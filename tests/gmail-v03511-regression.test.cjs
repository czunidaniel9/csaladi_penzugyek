'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',ctx);
for(const [name,p] of [['browser',ctx.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
 const parse=text=>p.parseInvoice({text});
 test(name+' generic due plus paid infers full invoice without losing outstanding',()=>{for(const label of ['Fizetendő','Amount due','Hátralék']){const r=parse('Kifizetett összeg: 5000 Ft\n'+label+': 15000 Ft');a.equal(r.amount,20000);a.equal(r.paidAmount,5000);a.equal(r.dueAmount,15000);a.equal(r.suggestedDue,15000);a.notEqual(r.status,'paid');a.equal(p.mergeRepresentations(r,r).suggestedDue,15000)}});
 test(name+' zero paid and paid date cannot certify payment',()=>{const r=parse('Végösszeg: 20000 Ft\nFizetés dátuma: 2026.12.03.\nKifizetett összeg: 0 Ft');a.equal(r.paymentConflict,true);a.equal(r.status,'unknown');a.equal(r.suggestedDue,null)});
 test(name+' inconsistent outstanding and paid values need review',()=>{for(const text of ['Kifizetett összeg: 5000 Ft\nHátralék: 16000 Ft','Kifizetett összeg: 25000 Ft\nHátralék: 0 Ft','Kifizetett összeg: 5000 Ft\nHátralék: 0 Ft','Kifizetett összeg: 0 Ft\nKifizetett összeg: 5000 Ft']){const r=parse('Végösszeg: 20000 Ft\n'+text);a.equal(r.paymentConflict,true,text);a.equal(r.status,'unknown');a.equal(r.suggestedDue,null)}});
 test(name+' signed credit never becomes positive expense',()=>{for(const text of ['Jóváíró számla\nVégösszeg: -5000 Ft','Credit note\nGrand total: HUF −5 000']){const r=parse(text);a.equal(r.amountExact,-5000);a.equal(r.creditDocument,true);a.equal(r.amount,null);a.equal(r.status,'unknown')}});
 test(name+' ambiguous slash date is not guessed',()=>{a.equal(parse('Invoice date: 12/31/2026').invoiceDate,'2026-12-31');a.equal(parse('Invoice date: 31/12/2026').invoiceDate,'2026-12-31');a.equal(parse('Invoice date: 12/03/2026').invoiceDate,null)});
 test(name+' separately labelled unit price and line amount',()=>{const r=parse('Megnevezés  Mennyiség  Egységár [HUF]  Bruttó ár [HUF]\nFehérje  2  3000  6000\nVégösszeg: 6000 Ft');a.equal(r.items[0].unitPrice,3000);a.equal(r.items[0].amount,6000);a.equal(r.items[0].category,'Edzés')});
}
