'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const gate=require('../kiadas/qa-gate.cjs'),R=require('../kiadas/release.cjs'),{checkServer}=require('./check-server.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
// Complete synthetic package + receipts in a temp folder. No network, no Netlify, no real backup folder.
function world(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'finance-release-')),root=path.join(tmp,'root'),w=(f,s)=>{const p=path.join(root,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s);};t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 w('public/release.json','{"version":"9.9.9","edition":"database-qa-only"}');for(const f of ['index.html','_headers','sw-v09.js','offline.html','privacy.html','terms.html','ocr-v6/tesseract.min.js','ocr-v6/worker.min.js','ocr-v6/lang/hun.traineddata.gz','ocr-v6/lang/eng.traineddata.gz','pdf-v6/pdf.mjs','pdf-v6/pdf.worker.mjs','sounds-v03534/coin.wav'])w('public/'+f,'x');
 for(const f of ['bank-sandbox.js','gmail-oauth-callback.js','gmail-token.js'])w('netlify/functions/'+f,'//');w('netlify.toml','');w('vercel.json','{}');w('api/a.js','//');w('server/a.cjs','//');w('tests/browser-a-test.py','');w('kiadas/a.cjs','');w('database/a.sql','');for(const f of ['00-INDITAS.cmd','01-MENTES.cmd','02-ELESITES.cmd','03-ADATBAZIS.cmd'])w(f,'');
 const qa=o=>w('TELJES-ELLENORZES.json',JSON.stringify({version:'9.9.9',status:'LOCAL_QA_PASS',sourceSha256:gate.digest(root),steps:[...gate.CORE,'browser-a-test.py'].map(label=>({label,status:'PASS'})),...o}));qa();
 const backupBase=path.join(tmp,'bk'),backup=(o={},name='20261208-100000-000')=>{const d=path.join(backupBase,name);fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,'main.dump'),'dump');fs.writeFileSync(path.join(d,'VISSZAALLITAS-PROBA.json'),JSON.stringify({status:'PASS',backupAt:new Date().toISOString(),sha256:sha('dump'),...o}));};backup();
 const calls=[],lines=[],answers=['IGEN','ELESITES'],cli=(args)=>{calls.push(args);return args[0]==='api'?JSON.stringify({id:'12345678-1234-1234-1234-123456789012',name:R.SITE,published_deploy:{id:'olddeploy'}}):'';};
 const o={root,backupBase,base:path.join(tmp,'out'),prompt:async()=>answers.shift(),database:async()=>R.DB_MARKER,cliFactory:()=>cli,live:async()=>({gmailConfigured:true}),node:'22.13.0',log:s=>lines.push(s)};
 return {root,w,qa,backup,backupBase,calls,lines,answers,o,deployed:()=>calls.some(c=>c[0]==='deploy')};
}
test('all gates pass: exactly one production deploy of the staged copy, production manifest, rollback point recorded',async t=>{const x=world(t);const r=await R.release(x.o);a.equal(r.deployed,true);a.equal(x.calls.filter(c=>c[0]==='deploy').length,1);const d=x.calls.find(c=>c[0]==='deploy');a.ok(d.includes('--prod')&&d.includes('--no-build')&&d.includes('12345678-1234-1234-1234-123456789012'));const j=JSON.parse(fs.readFileSync(path.join(r.target,'public/release.json')));a.equal(j.edition,'production');a.equal(j.version,'9.9.9');a.match(fs.readFileSync(path.join(r.target,'VISSZAALLITASI-PONT.txt'),'utf8'),/olddeploy/);a.equal(JSON.parse(fs.readFileSync(path.join(x.root,'public/release.json'))).edition,'database-qa-only');a.ok(!fs.existsSync(path.join(r.target,'tests')));});
test('--check runs every gate but never reaches Netlify or a prompt',async t=>{const x=world(t);x.o.prompt=()=>{throw Error('prompt');};const r=await R.release({...x.o,checkOnly:true});a.equal(r.deployed,false);a.equal(x.calls.length,0);});
const stops={
 'old Node':x=>{x.o.node='22.12.0';},
 'no QA receipt':x=>fs.rmSync(path.join(x.root,'TELJES-ELLENORZES.json')),
 'failed QA step':x=>x.qa({steps:[{label:gate.CORE[0],status:'FAIL'}]}),
 'skipped browser test':x=>x.qa({steps:gate.CORE.map(label=>({label,status:'PASS'}))}),
 'old QA status':x=>x.qa({status:'STOP'}),
 'Vercel config changed after QA':x=>x.w('vercel.json','{ }'),
 'Vercel API changed after QA':x=>x.w('api/a.js','changed'),
 'Vercel adapter changed after QA':x=>x.w('server/a.cjs','changed'),
 'source changed after QA':x=>x.w('public/app-1.js','changed'),
 'other version':x=>x.qa({version:'9.9.8'}),
 'no backup':x=>fs.rmSync(x.backupBase,{recursive:true}),
 'stale backup':x=>x.backup({backupAt:new Date(Date.now()-25*3600000).toISOString()}),
 'invalid backup date':x=>x.backup({backupAt:'x'}),
 'tampered backup':x=>x.backup({sha256:sha('other')}),
 'failed newest rehearsal':x=>x.backup({status:'FAIL'},'20261208-110000-000'),
 'unexpected database marker':x=>{x.o.database=async()=>'0.31-bound';},
 'database check unreachable':x=>{x.o.database=async()=>{throw Error('HTTP 500');};},
 'private document in public':x=>{x.w('public/szamla.pdf','x');x.qa();},
 'spreadsheet in an asset folder':x=>{x.w('public/ocr-v6/bank.csv','x');x.qa();},
 'PDF engine not installed':x=>{fs.rmSync(path.join(x.root,'public/pdf-v6/pdf.mjs'));x.qa();}
};
for(const [name,breakIt] of Object.entries(stops))test('release stops before Netlify: '+name,async t=>{const x=world(t);breakIt(x);await a.rejects(R.release(x.o));a.equal(x.calls.length,0);});
test('owner must confirm audio rights and type ELESITES exactly; nothing is deployed otherwise',async t=>{for(const answers of [['nem'],['igen'],['IGEN','elesites'],['IGEN','']]){const x=world(t);x.answers.splice(0,9,...answers);const r=await R.release(x.o);a.equal(r.deployed,false);a.equal(x.deployed(),false);}});
test('another Netlify project is refused',async t=>{const x=world(t);x.o.cliFactory=()=>args=>{x.calls.push(args);return JSON.stringify({id:'12345678-1234-1234-1234-123456789012',name:'masik'});};await a.rejects(R.release(x.o),/Nem a vart/);a.equal(x.deployed(),false);});
test('failed live check reports the rollback address',async t=>{const x=world(t);x.o.live=async()=>{throw Error('CSP');};await a.rejects(R.release(x.o),/VISSZAALLITAS: .*olddeploy/);});
test('live check: version, CSP, assets and function status are all required',async()=>{const ok=o=>async(url,opt={})=>{const p=new URL(url).pathname;if(p==='/release.json')return Response.json({version:o.version||'9.9.9',edition:'production'});if(p==='/')return new Response('',{headers:o.csp===false?{}:{'content-security-policy':"default-src 'self'"}});if(p.includes('gmail-token')){a.equal(opt.body,'{}');return new Response('',{status:o.gmail||401});}return new Response(null,{status:p===o.missing?404:200,headers:{'content-type':p.endsWith('.mjs')&&!o.mjs?'application/javascript':'application/octet-stream'}});};const q={tries:1,wait:0};a.deepEqual(await R.verifyLive('9.9.9',ok({}),q),{gmailConfigured:true});a.deepEqual(await R.verifyLive('9.9.9',ok({gmail:503}),q),{gmailConfigured:false});for(const bad of [{version:'0.35.24'},{csp:false},{gmail:404},{missing:'/pdf-v6/pdf.mjs'},{mjs:'octet'}])await a.rejects(R.verifyLive('9.9.9',ok(bad),q));});
test('database check accepts the marker that the live database really reports',async()=>{const replies=[Response.json({token:'a.b.c'}),Response.json('0.35.22-minor')];a.equal(await checkServer(async()=>replies.shift()),'0.35.22-minor');});
test('this package: real public folder contains only publishable files, launchers are CRLF, npm archives are pinned',()=>{const t=fs.mkdtempSync(path.join(os.tmpdir(),'finance-stage-'));try{try{R.stage(gate.ROOT,t);}catch(e){a.match(e.message,/^Hianyzo fajl: /);}}finally{fs.rmSync(t,{recursive:true,force:true});}
 for(const f of [...gate.files(path.join(gate.ROOT,'kiadas')),...['00-INDITAS.cmd','01-MENTES.cmd','02-ELESITES.cmd','03-ADATBAZIS.cmd'].map(f=>path.join(gate.ROOT,f))].filter(f=>f.endsWith('.cmd'))){const s=fs.readFileSync(f,'latin1');a.equal((s.match(/\n/g)||[]).length,(s.match(/\r\n/g)||[]).length,f);a.ok(!/[^\x00-\x7f]/.test(s),f);for(const l of s.split('\r\n'))a.ok(l.length<8191,f);}
 const pins=Object.keys(require('../kiadas/npm-integrity.cjs').PINS);const src=['prepare-pdf.cjs','prepare-ocr.cjs'].map(f=>fs.readFileSync(path.join(gate.ROOT,'kiadas',f),'utf8')).join();a.equal((src.match(/npm-integrity/g)||[]).length,2);a.equal(pins.length,3);});
