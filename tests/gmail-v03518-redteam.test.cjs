'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',c);
for(const [name,p] of [['browser',c.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
const parse=text=>p.parseInvoice({text,asOf:'2026-12-03'});
test(name+' future or cancelled payment wording is not paid',()=>{for(const t of ['A fizetés sikeres lesz.','Payment successful cancellation','Payment successful but reversed'])a.notEqual(parse('Végösszeg: 1000 Ft\n'+t).status,'paid');});
test(name+' invalid and competing invoice or due dates are surfaced',()=>{for(const t of ['Fizetési határidő: 2026.11.31.','Számla kelte: 2026.11.31.','Fizetési határidő: 2026.12.01.\nFizetési határidő: 2026.12.02.']){const r=parse('Végösszeg: 1000 Ft\nFizetés állapota: Kifizetve\n'+t);a.equal(r.status,'unknown');a.equal(r.paymentConflict,true);a.match(r.warning,/dátum/);}});
test(name+' equivalent date representations do not create false conflict',()=>{const r=parse('Végösszeg: 1000 Ft\nFizetési határidő: 2026.12.03.\nFizetési határidő: 2026. december 3.');a.equal(r.dueDate,'2026-12-03');a.equal(r.paymentConflict,false);});
test(name+' explicit outstanding balance cannot be explained away as printed total',()=>{const r=p.mergeRepresentations(parse('Végösszeg: 1000 Ft\nKifizetett összeg: 1000 Ft'),parse('Végösszeg: 1000 Ft\nHátralék: 1000 Ft'));a.equal(r.paymentConflict,true);a.equal(r.status,'unknown');a.ok(r.warning);});
test(name+' mixed priced and unpriced item lists flagged',()=>{const r=parse('Végösszeg: 1000 Ft\nTermék: Kenyér\nTej 2 db 1000 Ft');a.equal(r.itemConflict,true);a.ok(r.warning);});
test(name+' invalid total cannot be paid via explicit status',()=>{const r=parse('Végösszeg: 1000 Ft\nTotal: 15 EUR\nFizetés állapota: Kifizetve');a.equal(r.amountAmbiguous,true);a.equal(r.status,'unknown');a.ok(r.warning);});
test(name+' identity conflict persists across a third representation',()=>{const r=p.mergeRepresentations(p.mergeRepresentations(parse('Számlaszám: A-123\nVégösszeg: 1000 Ft'),parse('Számlaszám: B-123\nVégösszeg: 1000 Ft')),parse('Számlaszám: A-123\nVégösszeg: 1000 Ft'));a.equal(r.invoiceId,null);a.equal(r.invoiceIdentityConflict,true);a.equal(r.amountExact,null);});
test(name+' inconsistent payments always have a visible warning',()=>{const r=parse('Végösszeg: 1000 Ft\nKifizetett összeg: 1000 Ft\nKifizetett összeg: 500 Ft');a.equal(r.paymentConflict,true);a.ok(r.warning);});
}
test('Gmail MIME parser receives original raw text before clipping',()=>{const source=fs.readFileSync(require.resolve('../public/gmail-v035.js'),'utf8');a.ok(source.includes('mergeRepresentations(body,parse(raw))'));a.ok(source.includes('if(text||raw.length>200000)'));});
