'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm');
const {createDailyServer,expectedOfflineAssets}=require('../kiadas/test-daily.cjs');
const root=path.resolve(__dirname,'..'),pub=path.join(root,'public');
test('native daily loopback actually serves every service-worker cache asset, including all 20 sound WAVs',async()=>{
 const {server,missing}=createDailyServer(()=>{},()=>{});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const get=p=>new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port:server.address().port,path:p},res=>{const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>resolve({status:res.statusCode,type:res.headers['content-type'],body:Buffer.concat(chunks)}));}).on('error',reject)});
 try{
  const sw=await get('/sw-v09.js');assert.equal(sw.status,200);
  const declared=JSON.parse(sw.body.toString().match(/assets=(\[[^\]]+\])/)[1].replace(/'/g,'"'));
  assert.equal(new Set(declared).size,27);assert.deepEqual([...declared].sort(),expectedOfflineAssets);
  for(const name of declared){const r=await get(name);assert.equal(r.status,200,name);assert.deepEqual(r.body,fs.readFileSync(path.join(pub,name.slice(1))),name);if(name.endsWith('.wav'))assert.equal(r.type,'audio/wav');}
  // Execute the actual service-worker install/activate handlers with a simulated Cache API.
  // Cache.addAll performs real local HTTP reads, so a missing audio asset fails the install.
  const handlers={},cacheFiles=new Map(),oldCache='csaladi-penzugyek-offline-v00000',cacheNames=new Set([oldCache,'unrelated-cache']);let skipped=false,claimed=false;
  const cache={addAll:async names=>{for(const name of names){const r=await get(name);assert.equal(r.status,200,name);cacheFiles.set(name,r.body);}}};
  const ctx={self:{addEventListener:(name,fn)=>{handlers[name]=fn;},skipWaiting:async()=>{skipped=true;},clients:{claim:async()=>{claimed=true;}}},caches:{open:async name=>{cacheNames.add(name);return cache;},keys:async()=>[...cacheNames],delete:async name=>cacheNames.delete(name)}};
  vm.runInNewContext(sw.body.toString(),ctx);
  const event=async name=>{let promise;handlers[name]({waitUntil:p=>{promise=p;}});assert.ok(promise);await promise;};
  await event('install');assert.equal(skipped,true);assert.deepEqual([...cacheFiles.keys()].sort(),expectedOfflineAssets);
  await event('activate');assert.equal(claimed,true);assert.ok(!cacheNames.has(oldCache));assert.ok(cacheNames.has('unrelated-cache'));
  assert.deepEqual([...missing],[]);
  const start=(await get('/qa-start.js')).body.toString();const fake={dailyQA:{report(){}},runDailyQA:async()=>({ok:true})};vm.runInNewContext(start,{window:fake});
  assert.equal(fake.dailyQA.expectedOfflineCache,'csaladi-penzugyek-offline-v'+require('../public/release.json').version.replaceAll('.',''));assert.deepEqual(Array.from(fake.dailyQA.expectedOfflineAssets),expectedOfflineAssets);
  for(const p of ['/api/finance_bound','/sounds-v03534/manifest.json','/sounds-v03534/not-a-sound.wav','/qa-secret.js'])assert.equal((await get(p)).status,404,p);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('all browser key selectors refer to current calculator keys',()=>{
 const html=fs.readFileSync(path.join(pub,'index.html'),'utf8');
 const keys=new Set([...html.matchAll(/data-entry-key="([^"]+)"/g)].map(m=>m[1]));
 assert.ok(keys.has('0'));assert.ok(!keys.has('00'));
 const tests=fs.readdirSync(__dirname).filter(n=>/^browser-.*-test\.py$/.test(n));
 for(const name of tests){const text=fs.readFileSync(path.join(__dirname,name),'utf8');for(const m of text.matchAll(/data-entry-key="([a-z0-9]+)"/g))assert.ok(keys.has(m[1]),name+': removed calculator key '+m[1]);}
});
