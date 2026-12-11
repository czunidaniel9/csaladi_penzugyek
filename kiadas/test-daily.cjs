'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),http=require('node:http');
const root=path.resolve(__dirname,'..'),pub=path.join(root,'public'),fixture=path.join(root,'tests','daily-fixture');
const offlineCore=['/offline.html','/offline-v0333.css','/money-v03522.js','/daily-v0332.js','/trusted-device-v027.js','/offline-device-v0333.js','/offline-page-v0333.js'];
// Independent expectations: the public sound catalogue plus the minimal offline page.
const sounds=JSON.parse(fs.readFileSync(path.join(pub,'sounds-v03534','manifest.json'),'utf8')).map(m=>{
 if(typeof m.id!=='string'||!/^[-a-z0-9]+$/.test(m.id))throw Error('Invalid sound ID');
 return '/sounds-v03534/'+m.id+'.wav';
});
const expectedOfflineAssets=[...offlineCore,...sounds].sort();
function createDailyServer(resolveResult,rejectResult){
 const offlineHtml=fs.readFileSync(path.join(pub,'offline.html'),'utf8').replace('<script src="/daily-v0332.js">','<script src="/qa-offline-bootstrap.js"></script><script src="/daily-v0332.js">');
 const html=fs.readFileSync(path.join(pub,'index.html'),'utf8').replace('<script src="/daily-v0332.js"></script>','<script src="/qa-fixture.js"></script><script src="/daily-v0332.js"></script>').replace('</body>','<script src="/qa-test.js"></script><script src="/qa-start.js"></script></body>');
 const types={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json','.wav':'audio/wav'};
 const assets=new Map([['/qa-fixture.js',path.join(fixture,'fixture.js')],['/qa-test.js',path.join(fixture,'test.js')],['/qa-offline-bootstrap.js',path.join(fixture,'offline-bootstrap.js')]]);
 for(const n of fs.readdirSync(pub))if(/^[a-zA-Z0-9._-]+\.(?:js|css|png|webmanifest)$/.test(n)&&fs.statSync(path.join(pub,n)).isFile())assets.set('/'+n,path.join(pub,n));
 for(const n of sounds){const file=path.join(pub,n.slice(1));if(!fs.statSync(file).isFile())throw Error('Missing local sound asset: '+n);assets.set(n,file);}
 const expectedCache='csaladi-penzugyek-offline-v'+JSON.parse(fs.readFileSync(path.join(pub,'release.json'),'utf8')).version.replaceAll('.','');
 const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff'};
 const reply=(res,type,body)=>{res.writeHead(200,{...headers,'Content-Type':type});res.end(body);};
 const missing=new Set();
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(!/^127\.0\.0\.1:\d+$/.test(req.headers.host||'')){res.writeHead(403);res.end();return;}
  if(req.method==='POST'&&u.pathname==='/test-result'){
   let body='';req.on('data',x=>{body+=x;if(body.length>10000)req.destroy()});
   req.on('end',()=>{try{const r=JSON.parse(body);res.writeHead(200);res.end('OK');resolveResult(r)}catch{res.writeHead(400);res.end();rejectResult(Error('Invalid daily test result'));}});return;
  }
  if(req.method==='GET'){
   if(u.pathname==='/offline.html')return reply(res,'text/html; charset=utf-8',fs.readFileSync(path.join(pub,'offline.html')));
   if(u.pathname==='/qa-offline.html')return reply(res,'text/html; charset=utf-8',offlineHtml);
   if(u.pathname==='/')return reply(res,'text/html; charset=utf-8',html);
   if(u.pathname==='/qa-start.js')return reply(res,'text/javascript; charset=utf-8','window.dailyQA.expectedOfflineCache='+JSON.stringify(expectedCache)+';\nwindow.dailyQA.expectedOfflineAssets='+JSON.stringify(expectedOfflineAssets)+';\n'+fs.readFileSync(path.join(fixture,'start.js'),'utf8'));
   const f=assets.get(u.pathname);
   if(f){res.writeHead(200,{...headers,'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);return;}
   missing.add(u.pathname);
  }
  res.writeHead(404);res.end();
 });
 return {server,missing};
}
async function testDaily(exe,temp){
 let resolveResult,rejectResult;const result=new Promise((res,rej)=>{resolveResult=res;rejectResult=rej});
 const {server,missing}=createDailyServer(resolveResult,rejectResult);
 let child,timer;try{
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res)});
  child=cp.spawn(exe,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--proxy-server=http://127.0.0.1:1','--user-data-dir='+path.join(temp,'daily-browser-profile'),'http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore',windowsHide:true});
  child.once('error',rejectResult);child.once('exit',code=>rejectResult(Error('Daily browser exited '+code)));
  timer=setTimeout(()=>rejectResult(Error('Daily browser test timed out; local HTTP 404: '+[...missing].join(', '))),90000);
  const r=await result;
  if(!r.ok||r.checks?.length!==15)throw Error('Daily browser: '+(r.error||'Incomplete checks')+'; completed='+JSON.stringify(r.checks||[])+'; state='+JSON.stringify(r.diagnostic||{})+'; local HTTP 404: '+[...missing].join(', '));
  console.log('PASS: 15 daily browser checks, native encryption, cold-start UI and simulated API, no live data');return r;
 }finally{clearTimeout(timer);if(child&&!child.killed)child.kill();server.closeAllConnections();server.close();}
}
module.exports={testDaily,createDailyServer,expectedOfflineAssets};
