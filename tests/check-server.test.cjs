'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {checkServer}=require('./check-server.cjs');
const token='synthetic.header.signature';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
function mock(...replies){const calls=[];const fn=async(url,opt)=>{calls.push({url,opt});assert(replies.length,'unexpected fetch');return replies.shift()};return {fn,calls};}
for(const state of ['0.21-staged','0.21-secure','0.31-bound'])test('Release check obtains anonymous token and verifies '+state,async()=>{const {fn,calls}=mock(response({token}),response(state));assert.equal(await checkServer(fn),state);assert.equal(calls.length,2);assert.match(calls[0].url,/\/token\/anonymous$/);assert.equal(calls[0].opt.method,'GET');assert(!calls[0].opt.headers.Authorization);assert.match(calls[1].url,/\/rpc\/finance_release_status$/);assert.equal(calls[1].opt.headers.Authorization,'Bearer '+token);assert.equal(calls[1].opt.redirect,'error');});
test('Token endpoint 401 stops before release check',async()=>{const {fn,calls}=mock(response({},401));await assert.rejects(checkServer(fn),/anonymous token: HTTP 401/);assert.equal(calls.length,1);});
test('Missing or malformed token stops before release check',async()=>{for(const t of [undefined,'invalid','a.b.c\n']){const {fn,calls}=mock(response({token:t}));await assert.rejects(checkServer(fn),/invalid response/);assert.equal(calls.length,1);}});
test('Release endpoint 401 remains a hard stop',async()=>{const {fn}=mock(response({token}),response({},401));await assert.rejects(checkServer(fn),/release status: HTTP 401/);});
test('Wrong release state is not accepted',async()=>{const {fn}=mock(response({token}),response('NOT_READY'));await assert.rejects(checkServer(fn),/Unexpected release status/);});
