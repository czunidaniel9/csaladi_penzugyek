'use strict';
// Owner-run production release. Fails closed; every gate runs before the first Netlify command. Writes nothing to the database.
// Usage: node kiadas/release.cjs [--check]   (--check = gates and staging only, never deploys)
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process');
const gate=require('./qa-gate.cjs');
const SITE='comfy-speculoos-eea1ac',ORIGIN='https://'+SITE+'.netlify.app',DB_MARKER='0.35.22-minor',CLI='27.6.0',BACKUP_HOURS=24;
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const home=()=>process.env.LOCALAPPDATA||os.tmpdir();

function nodeProblem(v=process.versions.node){const [a,b]=v.split('.').map(Number);return a>22||(a===22&&b>=13)?null:'Node.js 22.13 vagy ujabb kell (most: '+v+').';}

// Newest folder written by 01-MENTES.cmd: readable dump, unchanged since, restored into a throw-away local cluster, at most 24 h old.
function latestBackup(base=path.join(home(),'Penzugyek_Biztonsagi_Mentes'),now=Date.now()){
 const no=problem=>({problem,dir:null});let dirs;try{dirs=fs.readdirSync(base,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort().reverse();}catch{return no('Nincs adatbazismentes. Elobb: 01-MENTES.cmd');}
 for(const d of dirs){let r;const dir=path.join(base,d);try{r=JSON.parse(fs.readFileSync(path.join(dir,'VISSZAALLITAS-PROBA.json'),'utf8'));}catch{continue;}
  const age=now-Date.parse(r.backupAt);if(r.status!=='PASS')return no('A legutobbi mentes visszaallitasi probaja nem sikerult: '+dir);
  if(!(age>=-300000&&age<=BACKUP_HOURS*3600000))return no('A legutobbi mentes regebbi '+BACKUP_HOURS+' oranal. Futtasd: 01-MENTES.cmd');
  try{if(sha(path.join(dir,'main.dump'))!==r.sha256)return no('A mentesfajl megvaltozott: '+dir);}catch{return no('A mentesfajl hianyzik: '+dir);}
  return {problem:null,dir,sha256:r.sha256};
 }
 return no('Nincs visszaallitassal ellenorzott mentes. Elobb: 01-MENTES.cmd');
}
const backupProblem=(base,now)=>latestBackup(base,now).problem;

// Only known public file kinds are staged, so a document dropped into public/ can never be published.
const TOP=/^(?:[a-z0-9-]+\.(?:js|mjs|css|html|png|webmanifest)|_headers|release\.json)$/,DIRS={'sounds-v03534':/^(?:[a-z0-9-]+\.wav|manifest\.json)$/,'ocr-v6':/^(?:[\w.-]+\/)*(?:[\w.-]+\.(?:js|wasm|gz|txt|md)|LICENSE|NOTICE|package\.json)$/,'pdf-v6':/^(?:[\w.-]+\/)*(?:[\w.-]+\.(?:mjs|js|wasm|bcmap|pfb|ttf|icc)|LICENSE[\w.-]*|package\.json)$/};
const REQUIRED=['index.html','_headers','release.json','sw-v09.js','offline.html','privacy.html','terms.html','ocr-v6/tesseract.min.js','ocr-v6/worker.min.js','ocr-v6/lang/hun.traineddata.gz','ocr-v6/lang/eng.traineddata.gz','pdf-v6/pdf.mjs','pdf-v6/pdf.worker.mjs'];
function stage(root,target){
 const pub=path.join(root,'public'),rel=f=>path.relative(pub,f).split(path.sep).join('/');const list=gate.files(pub).map(rel);
 const unknown=list.filter(f=>{const i=f.indexOf('/');return i<0?!TOP.test(f):!DIRS[f.slice(0,i)]?.test(f.slice(i+1));});
 if(unknown.length)throw Error('Ismeretlen fajl a public mappaban, nem publikaljuk: '+unknown.slice(0,5).join(', '));
 const missing=REQUIRED.filter(f=>!list.includes(f));if(missing.length)throw Error('Hianyzo fajl: '+missing.join(', ')+'. Elobb: 00-INDITAS.cmd');
 const put=(src,dst)=>{const t=path.join(target,dst);fs.mkdirSync(path.dirname(t),{recursive:true});fs.copyFileSync(src,t,fs.constants.COPYFILE_EXCL);};
 for(const f of list)put(path.join(pub,f),'public/'+f);
 for(const f of ['bank-sandbox.js','gmail-oauth-callback.js','gmail-token.js'])put(path.join(root,'netlify/functions',f),'netlify/functions/'+f);
 put(path.join(root,'netlify.toml'),'netlify.toml');
 const r=JSON.parse(fs.readFileSync(path.join(target,'public/release.json'),'utf8'));Object.assign(r,{edition:'production',gmailMode:'opt-in',databaseMigration:'03513-03516-03522-03523-applied'});fs.writeFileSync(path.join(target,'public/release.json'),JSON.stringify(r)+'\n');
 return list.length;
}

// The CLI is installed once next to the staging folders and started with node.exe directly: no shell, no quoting problems on Windows.
function makeCli(cwd,base){
 const dir=path.join(base,'netlify-cli-'+CLI),run=path.join(dir,'node_modules','netlify-cli','bin','run.js'),pkg=path.join(dir,'node_modules','netlify-cli','package.json');
 const ready=()=>{try{return JSON.parse(fs.readFileSync(pkg,'utf8')).version===CLI&&fs.existsSync(run)&&fs.existsSync(path.join(dir,'OK'));}catch{return false;}};
 if(!ready()){console.log('Netlify CLI '+CLI+' telepitese (egyszeri, 1-5 perc)...');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'package.json'),'{"private":true}');const w=process.platform==='win32';const r=cp.spawnSync(w?'npm.cmd':'npm',['install','--no-audit','--no-fund','--save-exact','--registry=https://registry.npmjs.org','netlify-cli@'+CLI],{cwd:dir,stdio:'inherit',shell:w,windowsHide:true});if(r.error||r.status!==0)throw Error('A Netlify CLI telepitese sikertelen.');fs.writeFileSync(path.join(dir,'OK'),CLI);if(!ready())throw Error('A Netlify CLI telepitese hianyos.');}
 const env={...process.env,NETLIFY_TELEMETRY_DISABLED:'1'};delete env.NETLIFY_SITE_ID;delete env.NETLIFY_AUTH_TOKEN;
 return (args,{capture=false}={})=>{const r=cp.spawnSync(process.execPath,[run,...args],{cwd,env,encoding:'utf8',maxBuffer:16e6,stdio:capture?['ignore','pipe','inherit']:'inherit'});if(r.error||r.status!==0)throw Error('Netlify parancs sikertelen: '+args[0]+'. Ellenorizd a Netlify Deploys oldalt, mielott ujrainditod.');return r.stdout;};
}
function siteInfo(cli){const s=JSON.parse(cli(['api','getSite','--data',JSON.stringify({site_id:SITE+'.netlify.app'})],{capture:true}));const id=s.id||s.site_id;if(s.name!==SITE||!/^[-a-f0-9]{36}$/i.test(id||''))throw Error('Nem a vart Netlify projekt.');return {id,previous:s.published_deploy?.id||s.deploy_id||null};}

async function verifyLive(version,fetcher=globalThis.fetch,{tries=12,wait=5000}={}){
 const get=(p,o={})=>fetcher(ORIGIN+p,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),...o});let seen='nincs valasz';
 for(let i=0;i<tries;i++){try{const r=await get('/release.json?t='+Date.now());const j=r.ok?await r.json():{};seen=j.version+' / '+j.edition;if(j.version===version&&j.edition==='production')break;}catch(e){seen=e.message;}if(i===tries-1)throw Error('Az eles oldal nem a v'+version+' verziot adja (latott: '+seen+').');await new Promise(r=>setTimeout(r,wait));}
 const home=await get('/');if(!home.ok||!/default-src 'self'/.test(home.headers.get('content-security-policy')||''))throw Error('A biztonsagi fejlecek (CSP) hianyoznak az eles oldalrol.');
 for(const p of ['/sw-v09.js','/offline.html','/pdf-v6/pdf.mjs','/ocr-v6/worker.min.js','/sounds-v03534/register.wav']){const r=await get(p,{method:'HEAD'});if(!r.ok)throw Error('Hianyzik az eles oldalrol: '+p+' (HTTP '+r.status+')');}
 // Unauthenticated probe: 401 = function live and configured, 503 = Google client ID/secret missing in Netlify.
 const g=await get('/.netlify/functions/gmail-token',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:'{}'});
 if(g.status!==401&&g.status!==503)throw Error('A Gmail-fuggveny nem mukodik (HTTP '+g.status+').');
 // With nosniff the browser refuses a module that is not served as JavaScript; PDF invoices would silently stop working.
 const m=await get('/pdf-reader-v035.mjs',{method:'HEAD'});if(!/javascript/i.test(m.headers.get('content-type')||''))throw Error('A PDF-olvaso modul hibas tipussal erkezik: '+m.headers.get('content-type'));return {gmailConfigured:g.status===401};
}

async function ask(question){const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});try{return (await rl.question(question)).trim();}finally{rl.close();}}

async function release({root=gate.ROOT,checkOnly=false,base=path.join(home(),'Penzugyek_Kiadas'),backupBase,prompt=ask,database=require('../tests/check-server.cjs').checkServer,cliFactory=makeCli,live=verifyLive,node,log=console.log}={}){
 const stop=p=>{if(p)throw Error(p);},version=gate.version(root);
 stop(nodeProblem(node));log('PASS: Node.js');
 stop(gate.qaProblem(root));log('PASS: teljes helyi QA, valtozatlan forras, v'+version);
 stop(backupProblem(backupBase));log('PASS: 24 oran beluli, visszaallitassal ellenorzott mentes');
 const marker=await database();if(marker!==DB_MARKER)throw Error('Az eles adatbazis jelzoje '+marker+', elvart: '+DB_MARKER+'.');log('PASS: eles adatbazis jelzoje '+marker+' (csak olvasas)');
 fs.mkdirSync(base,{recursive:true});const target=fs.mkdtempSync(path.join(base,'v'+version.replaceAll('.','')+'-'));const n=stage(root,target);log('PASS: '+n+' publikus fajl elokeszitve: '+target);
 if(checkOnly){log('ELLENORZES OK. Nem tortent elesites.');return {deployed:false,target};}
 const audio=await prompt('A 20 hangfajl (public/sounds-v03534) felhasznalasi jogat ellenorizted? Ird be: IGEN : ');if(audio!=='IGEN'){log('STOP: hanglicenc nincs jovahagyva. Nem tortent elesites.');return {deployed:false,target};}
 const cli=cliFactory(target,base);cli(['login']);const {id,previous}=siteInfo(cli);
 log('\nProjekt: '+SITE+'\nJelenlegi eles deploy (visszaallitasi pont): '+(previous||'ismeretlen')+'\nMost EGY eles deploy indul. Nincs adatbazis-modositas.');
 if(await prompt('Az elesiteshez ird be: ELESITES : ')!=='ELESITES'){log('STOP: nem tortent elesites.');return {deployed:false,target};}
 if(previous)fs.writeFileSync(path.join(target,'VISSZAALLITASI-PONT.txt'),'https://app.netlify.com/projects/'+SITE+'/deploys/'+previous+'\n');
 cli(['deploy','--site',id,'--dir','public','--functions','netlify/functions','--no-build','--prod','--message','v'+version]);
 try{const r=await live(version);log('PASS: az eles oldal a v'+version+' verziot adja, CSP, offline, PDF, OCR, hang es fuggvenyek elerhetok.');if(!r.gmailConfigured)log('FIGYELEM: GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET hianyzik a Netlify-bol; a Gmail-kapcsolat nem fog mukodni.');}
 catch(e){throw Error(e.message+'\nVISSZAALLITAS: https://app.netlify.com/projects/'+SITE+'/deploys/'+(previous||'')+' -> Publish deploy');}
 log('\nKOVETKEZO: 03-ADATBAZIS.cmd (szerveroldali adatvedelmi javitas).');log('\nMOST TE ELLENORIZD: belepes + MFA, egy 1 Ft-os tetel felvetele/torlese, Gmail-osszekapcsolas egy szamlaval, iPhone Safari es PWA.\nHiba eseten: https://app.netlify.com/projects/'+SITE+'/deploys/'+(previous||'')+' -> Publish deploy');
 return {deployed:true,target,previous};
}
module.exports={release,stage,makeCli,backupProblem,latestBackup,nodeProblem,siteInfo,verifyLive,SITE,ORIGIN,DB_MARKER};
if(require.main===module)release({checkOnly:process.argv.includes('--check')}).then(r=>{process.exitCode=r.deployed||process.argv.includes('--check')?0:1;}).catch(e=>{console.error('STOP: '+e.message);process.exitCode=1;});
