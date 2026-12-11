"use strict";
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8');
const offline=src('offline-page-v0333.js'),app=src('app-1.js');
const f=vm.runInNewContext('('+offline.slice(offline.indexOf('fmt=')+4,offline.indexOf(';let scope'))+')');
const g=vm.runInNewContext('('+app.slice(app.indexOf('function formatLedgerMoney('),app.indexOf('\n',app.indexOf('function formatLedgerMoney(')))+')');
test('cold-start offline amount matches ledger formatting including four digits and fractions',()=>{for(const [n,s] of [[1111,'1 111 Ft'],[1000,'1 000 Ft'],[999,'999 Ft'],[1234.56,'1 234,56 Ft'],[10000.23,'10 000,23 Ft'],[.01,'0,01 Ft'],[1e12,'1 000 000 000 000 Ft']]){a.equal(f(n),s);a.equal(f(n),g(n));}});
