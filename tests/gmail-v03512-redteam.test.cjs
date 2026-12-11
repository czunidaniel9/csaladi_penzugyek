'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',ctx);
for(const [name,p] of [['browser',ctx.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
const parse=text=>p.parseInvoice({text,asOf:'2026-12-03'});
test(name+' future payment date cannot establish paid status',()=>{const r=parse('Végösszeg: 1000 Ft\nFizetés dátuma: 2026.12.04.');a.equal(r.status,'unknown');a.equal(r.paymentConflict,true)});
test(name+' quoted successful payment is not evidence',()=>{for(const q of ['> A számla kifizetésre került.','On Dec 2, X wrote:\nA számla kifizetésre került.','-----Original Message-----\nA számla kifizetésre került.'])a.notEqual(parse('Végösszeg: 1000 Ft\n'+q).status,'paid')});
test(name+' select gross by header not trailing VAT',()=>{for(const q of ['2','2 db']){const r=parse('Megnevezés  Mennyiség  Egységár [HUF]  Bruttó ár [HUF]  ÁFA [HUF]\nFehérje  '+q+'  1000  2000  425\nVégösszeg: 2000 Ft');a.equal(r.items[0].amount,2000);a.equal(r.items[0].unitPrice,1000);a.equal(r.itemConflict,false)}});
test(name+' contradictory merchants within and across representations',()=>{const r=parse('Eladó: Alfa Kft\nKereskedő: Béta Kft\nVégösszeg: 1000 Ft');a.equal(r.merchant,null);a.equal(r.merchantConflict,true);const m=p.mergeRepresentations(parse('Eladó: Alfa Kft\nVégösszeg: 1000 Ft'),parse('Eladó: Béta Kft\nVégösszeg: 1000 Ft'));a.equal(m.merchant,null);a.equal(m.merchantConflict,true)});
test(name+' conflicting item lists retained as alternatives, no duplicate invention',()=>{const r=p.mergeRepresentations(parse('Termék: Fehérje\nVégösszeg: 1000 Ft'),parse('Termék: Kreatin\nVégösszeg: 1000 Ft'));a.equal(r.itemConflict,true);a.equal(r.itemAlternatives.length,2);a.equal(r.status,'unknown')});
test(name+' explicit zero conflicts with positive total',()=>{const r=parse('Végösszeg: 0 Ft\nBruttó végösszeg: 1000 Ft');a.equal(r.amount,null);a.equal(r.amountAmbiguous,true);const zero=parse('Végösszeg: 0 Ft');a.equal(zero.amountExact,0)});
test(name+' negative due never booked as expense',()=>{const r=parse('Fizetendő: -1000 Ft');a.equal(r.creditDocument,true);a.equal(r.amount,null);a.equal(r.amountExact,-1000)});
test(name+' outstanding only does not invent full total',()=>{const r=parse('Hátralék: 15000 Ft');a.equal(r.amountExact,null);a.equal(r.suggestedDue,15000);a.equal(r.status,'due')});
test(name+' item total mismatch detected',()=>{const r=parse('Fehérje 2 db 2000 Ft\nVégösszeg: 2500 Ft');a.equal(r.itemSum,2000);a.equal(r.itemConflict,true);a.match(r.warning,/tételösszegek/)});
}
