'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {discoverPG}=require('./local-pg-discovery.cjs');
test('QA PostgreSQL discovery skips incomplete binary-only install and locates a complete installation',()=>{
 const t=fs.mkdtempSync(path.join(os.tmpdir(),'finance-pg-discover-'));try{
 const ext=process.platform==='win32'?'.exe':'',bad=path.join(t,'incomplete','bin'),good=path.join(t,'complete','bin'),share=path.join(t,'complete','share');
 for(const d of [bad,good]){fs.mkdirSync(d,{recursive:true});for(const n of ['initdb','pg_ctl','psql','pg_dump','pg_restore','createdb','postgres'])fs.writeFileSync(path.join(d,n+ext),'fixture');}
 fs.mkdirSync(path.join(share,'extension'),{recursive:true});for(const f of ['postgres.bki','postgresql.conf.sample','pg_hba.conf.sample','extension/pgcrypto.control'])fs.writeFileSync(path.join(share,f),'fixture');
 const r=discoverPG({PG_BIN:bad,PATH:good},process.platform==='win32'?'win32':'test');assert.equal(r.bin,good);assert.equal(r.share,share);assert.ok(r.rejected.some(x=>x.includes(bad)&&x.includes('postgres.bki')));
 }finally{fs.rmSync(t,{recursive:true,force:true});}
});
test('native offline fixture uses the release-specific cache and verifies existence before opening it',()=>{
 const root=path.join(__dirname,'..'),runner=fs.readFileSync(path.join(root,'kiadas/test-daily.cjs'),'utf8'),fixture=fs.readFileSync(path.join(__dirname,'daily-fixture/test.js'),'utf8');
 assert.ok(runner.includes(".version.replaceAll('.','')"));assert.ok(runner.includes('window.dailyQA.expectedOfflineCache='));assert.ok(fixture.includes('financeCaches.length===1&&financeCaches[0]===expectedCache'));assert.ok(fixture.indexOf('financeCaches.length===1')<fixture.indexOf('caches.open(expectedCache)'));assert.ok(!fixture.includes('offline-v0358'));
});
