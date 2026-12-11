'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',c);
for(const [name,p] of [['browser',c.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
const parse=text=>p.parseInvoice({text,asOf:'2026-12-03'});
test(name+' currency conflicts fail closed',()=>{for(const t of ['Pénznem: EUR\nVégösszeg: 1000 Ft','Currency: HUF\nCurrency: USD\nGrand total: 1000 HUF']){const r=parse(t);a.equal(r.amountExact,null);a.equal(r.amountAmbiguous,true);a.notEqual(r.status,'paid');a.ok(r.warning);}});
test(name+' a single decimal place is exact',()=>{for(const t of ['Végösszeg: 12,5 Ft','Végösszeg: 12.5 Ft','Pénznem: HUF\nVégösszeg: 12,5']){const r=parse(t);a.equal(r.amountExact,12.5);a.equal(r.amount,null);}});
test(name+' multiple or invalid payment dates are flagged',()=>{for(const t of ['Fizetés dátuma: 2026.12.02.\nFizetés dátuma: 2026.12.03.','Fizetés dátuma: 2026.11.31.']){const r=parse('Végösszeg: 1000 Ft\n'+t+'\nA fizetés sikeres.');a.equal(r.paymentConflict,true);a.equal(r.paidDate,null);a.equal(r.status,'unknown');}});
test(name+' competing invoice identifiers are not silently lost',()=>{const r=parse('Számlaszám: A-123\nSzámlaszám: B-123\nVégösszeg: 1000 Ft\nA fizetés sikeres.');a.equal(r.invoiceId,null);a.equal(r.status,'unknown');a.match(r.warning,/számlaszám/);});
test(name+' payment question is not confirmation',()=>{a.notEqual(parse('Végösszeg: 1000 Ft\nPayment successful?').status,'paid');a.notEqual(parse('Végösszeg: 1000 Ft\nA fizetés sikeres? Ellenőrizze.').status,'paid');a.equal(parse('Végösszeg: 1000 Ft\nA fizetés sikeres.').status,'paid');});
test(name+' merged balance inconsistency blocks payment and suggestion',()=>{const r=p.mergeRepresentations(parse('Végösszeg: 1000 Ft\nKifizetett összeg: 800 Ft'),parse('Végösszeg: 1000 Ft\nHátralék: 500 Ft'));a.equal(r.paymentConflict,true);a.equal(r.status,'unknown');a.equal(r.suggestedDue,null);a.ok(r.warning);});
test(name+' truncated input cannot be accepted as complete',()=>{const r=parse('Végösszeg: 1000 Ft\nA fizetés sikeres.\n'+'X'.repeat(200001)+'\nVégösszeg: 1500 Ft');a.equal(r.incompleteSource,true);a.equal(r.amountExact,null);a.equal(r.status,'unknown');a.ok(r.warning);});
}
