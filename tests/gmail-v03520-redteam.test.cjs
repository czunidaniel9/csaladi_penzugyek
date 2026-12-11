'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',c);
for(const [name,p] of [['browser',c.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
const parse=text=>p.parseInvoice({text,asOf:'2026-12-03'});
test(name+' signed line amount survives and is reconciled with discounts',()=>{for(const t of ['-100 Ft','−100 Ft','HUF -100','-100,50 Ft']){const total=t.includes(',50')?'999,50':'1000';const r=parse('Termék 1 db 1100 Ft\nKedvezmény 1 db '+t+'\nVégösszeg: '+total+' Ft');a.equal(r.items[1].amount,t.includes(',50')?-100.5:-100);a.equal(r.itemConflict,false);}});
test(name+' mixed thousands separators are not silently reinterpreted',()=>{for(const t of ['1.234 567 Ft','1 234.567 Ft']){const r=parse('Végösszeg: '+t);a.equal(r.amountExact,null);a.ok(r.warning);}});
test(name+' an unlabelled multiple-price row cannot assert a gross amount',()=>{const r=parse('Fehérje 2 db 500 Ft 1000 Ft\nVégösszeg: 1000 Ft');a.equal(r.items[0].amount,null);a.equal(r.itemConflict,true);});
test(name+' zero balance conflicts with explicit unpaid status',()=>{const r=parse('Végösszeg: 1000 Ft\nHátralék: 0 Ft\nFizetés állapota: Fizetendő');a.equal(r.status,'unknown');a.ok(r.warning);});
test(name+' invalid as-of date cannot establish payment from date alone',()=>{const r=p.parseInvoice({text:'Végösszeg: 1000 Ft\nFizetés dátuma: 2026.12.04.',asOf:'bad'});a.equal(r.status,'unknown');a.ok(r.warning);});
test(name+' similar merchant prefix is not evidence of duplicate order',()=>{const r={merchant:'Bolt',orderId:'AB-123',amount:1000};a.equal(p.bookedOrder(r,[{type:'expense',amount:1000,name:'Boltos – termék',note:'Rendelés: AB-123'}]),false);a.equal(p.bookedOrder(r,[{type:'expense',amount:1000,name:'Bolt – termék',note:'Rendelés: AB-123'}]),true);});
}
