const {test}=require('node:test');const assert=require('node:assert/strict');const {allocateHousehold}=require('../public/family-v021.js');
test('Equal split of odd amount, exact total',()=>assert.deepEqual(allocateHousehold(1001,[1,1]),[501,500]));
test('Weighted, zero weight, exact total',()=>assert.deepEqual(allocateHousehold(10001,[60,40,0]),[6001,4000,0]));
test('Large sums use exact integer arithmetic',()=>{let x=allocateHousehold(1e12,[9999,10000,9998]);assert.equal(x.reduce((a,b)=>a+b,0),1e12);assert(x.every(Number.isSafeInteger));});
test('Invalid weights and amounts rejected',()=>{for(const a of [[0,[1]], [1,[0,0]],[1,[-1,2]],[1,[1.5,2]],[1.5,[1]], [1,[10001]]])assert.throws(()=>allocateHousehold(...a));});
