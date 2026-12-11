'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),d=require('../public/daily-v0332.js');
test('offline positive whole-HUF amount rejects malformed grouping',()=>{for(const t of ['1 2 3','1\t000','1\n000','12  345','0','-500','1.5','1000000000001'])a.equal(d.wholeHuf(t),null,t);for(const [t,n] of [['1 234',1234],['1\u202f234',1234],['1234',1234],['1 000 000',1e6]])a.equal(d.wholeHuf(t),n,t);});
test('offline queue and server rows must have unique identifiers before reconciliation',()=>{const t={id:'a',amount:1000};a.throws(()=>d.reconcile([],[t,t]));a.throws(()=>d.reconcile([t,{...t,amount:2000}],[t]));a.deepEqual(d.reconcile([],[t]),[t]);});
