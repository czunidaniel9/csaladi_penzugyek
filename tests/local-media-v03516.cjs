'use strict';
// Actual Poppler/Tesseract fixture recognition, NOT PDF.js or Tesseract.js browser integration.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(root,'public/gmail-invoice-v035.js'),'utf8')+'\nglobalThis.parse=financeGmailInvoice.parseInvoice',ctx);
const pdf=f=>ctx.parse({text:execFileSync('pdftotext',['-layout',path.join(__dirname,'pdf-fixture',f),'-'],{encoding:'utf8',timeout:30000})});
const simple=pdf('invoice.pdf');a.equal(simple.amount,189990);a.ok(simple.items.some(i=>i.name==='Samsung TV'));console.log('PASS: actual PDF text extraction: 189990 HUF, Samsung TV');
const table=pdf('table-invoice.pdf');a.equal(table.amount,6860);a.equal(table.items.length,2);a.equal(table.items[0].amount,5128.55);a.equal(table.items[1].amount,1730);a.equal(table.status,'paid');a.equal(table.itemConflict,true);console.log('PASS: actual table PDF extraction, exact rows, 1.45 HUF mismatch flagged');
const raw=execFileSync('tesseract',[path.join(__dirname,'ocr-fixture','receipt.png'),'stdout','-l','hun+eng'],{encoding:'utf8',timeout:30000});const cap=require('../public/capture-v028.js');a.equal(cap.receipt(raw).amount,12490);a.equal(cap.receipt(raw).date,'2026-12-03');a.equal(cap.merchant(raw).name,'Lidl');console.log('PASS: actual image OCR hun+eng and application parser');
