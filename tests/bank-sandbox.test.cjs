'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');
const {makeHandler,checkState,makeState,approvalUrl}=require('../netlify/functions/bank-sandbox.js');
const APP='20850f36-9e97-454f-9564-5180cd77c575',ORIGIN='https://comfy-speculoos-eea1ac.netlify.app',SPACE='12345678-1234-1234-1234-123456789012',SUB='11111111-1111-1111-1111-111111111111',OTHER='22222222-2222-2222-2222-222222222222';
const key=crypto.generateKeyPairSync('rsa',{modulusLength:2048});const env={ENABLE_BANKING_APP_ID:APP,ENABLE_BANKING_PRIVATE_KEY:key.privateKey.export({format:'pem',type:'pkcs8'})};const NOW=1796120000;
const token=(sub=SUB)=>Buffer.from(JSON.stringify({alg:'test'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub,exp:NOW+600})).toString('base64url')+'.test-signature';
const request=(action,extra={},headers={})=>({httpMethod:'POST',headers:{origin:ORIGIN,'x-finance-session':token(),'x-finance-mfa':'a'.repeat(64),'x-finance-sid':'55555555-5555-4555-8555-555555555555','x-finance-binding':'b'.repeat(64),...headers},body:JSON.stringify({action,space:SPACE,...extra})});
const tx=(ref,a,i,name,memo)=>({entry_reference:ref,transaction_amount:{currency:'HUF',amount:String(a)},credit_debit_indicator:i,status:'BOOK',creditor:{name},debtor:{name},remittance_information:[memo]});
const rows=[tx('TEST-001',550000,'CRDT','Munkáltató','Munkabér'),tx('TEST-002',12450,'DBIT','Lidl','Bevásárlás'),tx('TEST-003',20000,'DBIT','MOL','Tankolás')];
function fixture(options={}){const calls=[];let codeUsed=false;const handler=makeHandler({env:options.env||env,allowedUser:SUB,clock:()=>NOW,fetcher:async(url,opt)=>{
 const u=new URL(url);calls.push({path:u.pathname,method:opt.method});const data=x=>new Response(JSON.stringify(x),{status:200});
 if(u.pathname.endsWith('/rpc/finance_bound')){assert.equal(opt.headers.Authorization,'Bearer '+token());assert.equal(opt.headers['x-finance-session'],undefined);assert.deepEqual(JSON.parse(opt.body),{op:'secure',args:{op:'list_spaces',args:{},proof:'a'.repeat(64)},sid:'55555555-5555-4555-8555-555555555555',binding:'b'.repeat(64)});if(options.badToken)return new Response('{}',{status:401});return data([{id:SPACE,role:options.role||'owner'}]);}
 const [h,p,s]=opt.headers.Authorization.slice(7).split('.');assert.equal(JSON.parse(Buffer.from(h,'base64url')).kid,APP);assert(crypto.verify('sha256',Buffer.from(h+'.'+p),key.publicKey,Buffer.from(s,'base64url')));
 if(u.pathname==='/application')return data({kid:APP,active:true,environment:options.environment||'SANDBOX',services:['AIS'],redirect_urls:[ORIGIN+'/']});
 if(u.pathname==='/aspsps')return data({aspsps:[{name:'Mock ASPSP',country:'HU',maximum_consent_validity:86400},{name:'Oberbank',country:'HU'}]});
 if(u.pathname==='/auth'){const b=JSON.parse(opt.body);assert.deepEqual(b.aspsp,{name:'Mock ASPSP',country:'HU'});assert.equal(b.access.transactions,true);assert.equal(b.access.balances,false);assert.equal(b.redirect_url,ORIGIN+'/');return data({url:options.badRedirect?'https://evil.example/':'https://tilisy-sandbox.enablebanking.com/test'});}
 if(u.pathname==='/sessions'){if(codeUsed)return new Response('{}',{status:400});codeUsed=true;return data({aspsp:{name:'Mock ASPSP',country:'HU'},psu_type:'personal',accounts:[{uid:SPACE,currency:'HUF'}],session_id:'NEVER_RETURN_THIS'});}
 if(u.pathname.endsWith('/transactions'))return data({transactions:options.rows||rows});
 assert.fail('Unexpected outbound call '+u.pathname);
 }});return {handler,calls};}
const parse=r=>JSON.parse(r.body);
test('Sandbox end to end; only fake rows returned, no session identifier or database writes',async()=>{const {handler,calls}=fixture();const st=await handler(request('status'));assert.equal(st.statusCode,200);assert.equal(parse(st).banks.length,2);const start=await handler(request('start',{bank:'Mock ASPSP'}));assert.equal(start.statusCode,200);const state=parse(start).state;assert.equal(parse(start).expiresAt,(NOW+600)*1000);const fin=await handler(request('finish',{state,code:'synthetic-code'}));assert.equal(fin.statusCode,200);assert.equal(parse(fin).first,3);assert.equal(parse(fin).second,0);assert.equal(parse(fin).net,517550);assert.equal(parse(fin).saved,false);assert(!fin.body.includes('NEVER_RETURN_THIS'));assert.deepEqual(parse(fin).rows.map(r=>r.category),['Munkabér','Bevásárlás','Tankolás']);assert(calls.every(c=>!c.path.includes('payments')&&!c.path.includes('save_delta')));const replay=await handler(request('finish',{state,code:'synthetic-code'}));assert.equal(replay.statusCode,502);});
test('Reject missing authentication, untrusted origin, invalid token and non-owner roles',async()=>{for(const r of ['viewer','editor','superadmin']){const f=fixture({role:r});assert.equal((await f.handler(request('status'))).statusCode,403);assert.equal(f.calls.length,1);}const f=fixture();assert.equal((await f.handler(request('status',{}, {'x-finance-session':''}))).statusCode,401);assert.equal((await f.handler(request('status',{}, {origin:'https://evil.example'}))).statusCode,403);assert.equal(f.calls.length,0);const bad=fixture({badToken:true});assert.equal((await bad.handler(request('status'))).statusCode,401);assert.equal(bad.calls.length,1);});
test('No real bank even if provided by caller; production API app rejected',async()=>{const f=fixture();assert.equal((await f.handler(request('start',{bank:'K&H'}))).statusCode,400);assert(!f.calls.some(c=>c.path==='/auth'));const real=fixture({environment:'PRODUCTION'});assert.equal((await real.handler(request('start',{bank:'Mock ASPSP'}))).statusCode,503);assert(!real.calls.some(c=>c.path==='/auth'));});
test('OAuth state bound to user and space, expires, rejects modification',()=>{const state=makeState(key.privateKey,SUB,SPACE,NOW);assert(checkState(key.privateKey,state,SUB,SPACE,NOW));assert(checkState(key.privateKey,state,SUB,SPACE,NOW+599));assert(!checkState(key.privateKey,state,OTHER,SPACE,NOW));assert(!checkState(key.privateKey,state,SUB,OTHER,NOW));assert(!checkState(key.privateKey,state,SUB,SPACE,NOW+600));assert(!checkState(key.privateKey,(state[0]==='x'?'y':'x')+state.slice(1),SUB,SPACE,NOW));});
test('Wrong state fails before external bank request',async()=>{const f=fixture();const state=makeState(key.privateKey,OTHER,SPACE,NOW);assert.equal((await f.handler(request('finish',{state,code:'code'}))).statusCode,400);assert.equal(f.calls.length,1);});
test('Reject unexpected redirect and lookalike domains',async()=>{for(const u of ['http://tilisy-sandbox.enablebanking.com/','https://tilisy-sandbox.enablebanking.com.evil.example/','https://x@tilisy-sandbox.enablebanking.com/','https://tilisy-sandbox.enablebanking.com:444/'])assert.throws(()=>approvalUrl(u));const f=fixture({badRedirect:true});assert.equal((await f.handler(request('start',{bank:'Mock ASPSP'}))).statusCode,502);});
test('Wrong amount, missing transaction and missing key fail closed',async()=>{for(const wrong of [rows.slice(0,2),[{...rows[0],transaction_amount:{currency:'HUF',amount:'1'}},...rows.slice(1)]]){const f=fixture({rows:wrong});const s=await f.handler(request('start',{bank:'Mock ASPSP'}));assert.equal((await f.handler(request('finish',{state:parse(s).state,code:'code'}))).statusCode,502);}const f=fixture({env:{}});assert.equal((await f.handler(request('status'))).statusCode,503);});

test('Another owner cannot use the developer Sandbox credentials',async()=>{const f=fixture();assert.equal((await f.handler(request('status',{}, {'x-finance-session':token(OTHER)}))).statusCode,403);assert.equal(f.calls.length,0);});

test('Application-specific session header; legacy Authorization alone is not accepted',async()=>{const f=fixture();assert.equal((await f.handler(request('status',{}, {'x-finance-session':'',authorization:'Bearer '+token()}))).statusCode,401);assert.equal(f.calls.length,0);assert.equal((await f.handler(request('status',{}, {'x-finance-session':token()+',invalid'}))).statusCode,401);assert.equal(f.calls.length,0);assert.equal((await f.handler(request('status'))).statusCode,200);});

const {decodePrivateKey}=require('../netlify/functions/bank-sandbox.js');
const canonical='PKCS8:'+key.privateKey.export({format:'der',type:'pkcs8'}).toString('base64');
const fingerprint=k=>crypto.createPublicKey(k).export({format:'der',type:'spki'}).toString('hex');
test('Canonical one-line PKCS8, native PEM, literal escaped CRLF and flattened PEM recover identical signing key',async()=>{
 const pem=env.ENABLE_BANKING_PRIVATE_KEY;
 const variants=[canonical,pem,pem.replace(/\n/g,'\\n'),pem.replace(/\n/g,'\\r\\n'),pem.replace(/\n/g,' '),JSON.stringify(pem),key.privateKey.export({format:'pem',type:'pkcs1'}),'\ufeff'+canonical];
 for(const value of variants){assert.equal(fingerprint(decodePrivateKey(value)),fingerprint(key.privateKey));const f=fixture({env:{...env,ENABLE_BANKING_PRIVATE_KEY:value}});assert.equal((await f.handler(request('status'))).statusCode,200);}
});
test('Missing, masked, malformed and non-RSA secrets are distinguished without exposing the input',async()=>{
 const ec=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'pem',type:'pkcs8'});
 for(const [value,expected] of [[undefined,'01'],['********','02'],['bad-secret-example','03'],['PKCS8:'+Buffer.from('bad-key').toString('base64'),'04'],[ec,'05']]){
  const f=fixture({env:{...env,ENABLE_BANKING_PRIVATE_KEY:value}});const r=await f.handler(request('status'));assert.equal(r.statusCode,503);assert.match(parse(r).message,new RegExp('BANK-KEY-'+expected));assert.equal(f.calls.length,1);if(value)assert(!r.body.includes(value));
 }
});
test('A different valid RSA key does not bypass bank-side signature verification',async()=>{
 const h=makeHandler({env,allowedUser:SUB,clock:()=>NOW,fetcher:async(url)=>url.includes('finance_bound')?new Response(JSON.stringify([{id:SPACE,role:'owner'}])):new Response('{}',{status:401})});const r=await h(request('status'));assert.equal(r.statusCode,502);assert.match(parse(r).message,/BANK-KEY-06/);
});

test('Bank API is not contacted without second-factor proof',async()=>{const f=fixture();assert.equal((await f.handler(request('status',{}, {'x-finance-mfa':''}))).statusCode,401);assert.equal(f.calls.length,0);});
