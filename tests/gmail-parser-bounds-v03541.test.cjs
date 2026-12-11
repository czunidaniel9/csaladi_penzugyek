'use strict';
// Mail is parsed on the UI thread: a maximum-size mail must parse well under 200 ms in both parser copies,
// item work is capped, and the summary amount is still detected.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(require.resolve('../public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parser=financeGmailInvoice',ctx);
const fill=(head,line,tail,max=199900)=>{let out=head,i=0;for(;;){const l=line(i);if(out.length+l.length+tail.length>=max)break;out+=l;i++;}return out+tail;};
const mails={
 table:fill('Megnevezés  Mennyiség  Egységár [HUF]  Bruttó ár [HUF]\n',i=>'T'+(i%10)+'  1  1  1\n','Végösszeg: 15000 Ft'),
 rows:fill('Megnevezés  Mennyiség  Egységár  Bruttó ár\n',i=>'Tea '+i+' 1 db 1 Ft\n','Végösszeg: 15000 Ft'),
 labels:fill('',i=>'Termék: T'+i+'\n','Végösszeg: 1000 Ft'),
 labelsCrLf:fill('Végösszeg: 1000 Ft\r\n',i=>'Termék: T'+i+'\r\n',''),
 tinyLines:fill('Végösszeg: 1000 Ft\n',()=>'x\n',''),
 fields:fill('Végösszeg: 1000 Ft\n',()=>'Kelt: 1\n',''),
 css:fill('Végösszeg: 1000 Ft\n',()=>'@media x{\n',''),
};
const time=(p,text)=>{let best=Infinity,r;for(let k=0;k<3;k++){const t=process.hrtime.bigint();r=p.parseInvoice({subject:'Számla',sender:'Bolt <info@bolt.hu>',text,asOf:'2026-12-09'});best=Math.min(best,Number(process.hrtime.bigint()-t)/1e6);}return {r,ms:best};};
for(const [name,p] of [['browser',ctx.parser],['server',require('../netlify/functions/lib/gmail-invoice.cjs')]]){
 test(name+' maximum-size mails parse well under 200 ms',()=>{const slow=[];for(const [kind,text] of Object.entries(mails)){a.ok(text.length>199000&&text.length<=200000);const {ms}=time(p,text);if(ms>=150)slow.push(kind+': '+ms.toFixed(0)+' ms');}a.deepEqual(slow,[]);});
 test(name+' 15 000 product lines: items capped, summary amount still detected',()=>{
  const {r}=time(p,mails.table);a.ok(mails.table.split('\n').length>15000);
  a.equal(r.items.length,1000);a.equal(r.itemsTruncated,true);a.equal(r.amount,15000);a.equal(r.amountExact,15000);a.equal(r.currency,'HUF');a.equal(r.itemSum,null);a.equal(r.incompleteSource,false);
  a.match(r.warning,/Túl sok tétel: csak az első 1000 tétel látható/);
 });
 test(name+' up to 1000 items are complete and unflagged; one more is flagged',()=>{
  const doc=n=>'Megnevezés  Mennyiség  Egységár [HUF]  Bruttó ár [HUF]\n'+Array.from({length:n},(_,i)=>'Termék '+(i+1)+'  1  100  100').join('\n')+'\nVégösszeg: '+(n*100)+' Ft';
  const full=p.parseInvoice({text:doc(1000)});a.equal(full.items.length,1000);a.equal(full.itemsTruncated,undefined);a.equal(full.itemSum,100000);a.equal(full.itemConflict,false);a.equal(full.warning,'');a.equal(full.amount,100000);
  const over=p.parseInvoice({text:doc(1001)});a.equal(over.items.length,1000);a.equal(over.itemsTruncated,true);a.equal(over.amount,100100);
 });
 test(name+' an absurd number of lines is marked incomplete instead of being parsed slowly',()=>{const {r}=time(p,mails.tinyLines);a.equal(r.incompleteSource,true);a.equal(r.amount,null);a.match(r.warning,/túl hosszú/);});
}
