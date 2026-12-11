const test=require('node:test'),assert=require('node:assert/strict');
const adapter=require('../server/adapter.cjs');
function res(){return {headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},end(b){this.body=b}}}
test('adapter preserves body, authorization, query and response',async()=>{let r=res();await adapter(async e=>{assert.equal(e.body,'{"a":1}');assert.equal(e.headers.authorization,'Bearer test');assert.equal(e.queryStringParameters.state,'abc');return {statusCode:303,headers:{Location:'/#test'},body:''}})({url:'/api/test?state=abc',method:'POST',headers:{authorization:'Bearer test'},body:{a:1}},r);assert.equal(r.code,303);assert.equal(r.headers.Location,'/#test')});
test('oversize rejected before handler',async()=>{let r=res();await adapter(()=>{throw Error('must not run')})({url:'/',body:'x'.repeat(24001)},r);assert.equal(r.code,413)});
