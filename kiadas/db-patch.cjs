'use strict';
// Owner-run: applies (or with --visszaallitas rolls back) the 03541 server fixes on the live database.
// Every gate runs before the connection string is asked for. The SQL itself is one transaction and changes nothing on any STOP.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),readline=require('node:readline');
const R=require('./release.cjs'),gate=require('./qa-gate.cjs'),{parseNeonConnection}=require('./neon-conn.cjs');
const SQL={apply:'database/03541-adatvedelem.sql',rollback:'database/03541-adatvedelem-rollback.sql'};
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function rehearsalProblem(dir,root=gate.ROOT){
 let m;try{m=JSON.parse(fs.readFileSync(path.join(dir,'MIGRACIO-PROBA-03541.json'),'utf8'));}catch{return 'Nincs probafuttatas a mentes masolatan. Futtasd ujra: 01-MENTES.cmd';}
 if(m.status==='ALREADY_APPLIED')return 'A 03541 mar telepitve van. Nincs teendo.';
 if(m.status!=='PASS')return 'A probafuttatas a mentes masolatan nem sikerult: '+(m.error||m.status)+'. Kuldd el: '+path.join(dir,'ELES-FUGGVENYEK-03541.sql');
 const r=JSON.parse(fs.readFileSync(path.join(dir,'VISSZAALLITAS-PROBA.json'),'utf8'));
 if(m.backupSha256!==r.sha256)return 'A probafuttatas masik mentesen tortent. Futtasd ujra: 01-MENTES.cmd';
 if(m.migrationSha256!==sha(path.join(root,SQL.apply)))return 'Az SQL fajl a probafuttatas ota megvaltozott. Futtasd ujra: 01-MENTES.cmd';
 return null;
}
async function liveProblem(version,fetcher=globalThis.fetch){
 try{const r=await fetcher(R.ORIGIN+'/release.json?t='+Date.now(),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});const j=r.ok?await r.json():{};if(j.version===version&&j.edition==='production')return null;return 'Elobb az alkalmazast eleseitsd (02-ELESITES.cmd). Az eles oldal most: '+j.version+' / '+j.edition;}
 catch(e){return 'Az eles oldal nem erheto el: '+e.message;}
}
function secretPrompt(question){return new Promise(res=>{const rl=readline.createInterface({input:process.stdin,output:process.stdout,terminal:true});rl._writeToOutput=s=>{if(s.startsWith(question))rl.output.write(question);};rl.question(question,a=>{rl.close();process.stdout.write('\n');res(a);});});}
async function ask(q){const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});try{return (await rl.question(q)).trim();}finally{rl.close();}}
function psqlRunner(){const {discoverPG}=require('../tests/local-pg-discovery.cjs'),pg=discoverPG();if(!pg.bin)throw Error('Nincs helyi PostgreSQL 17. Elobb: 00-INDITAS.cmd');const exe=path.join(pg.bin,process.platform==='win32'?'psql.exe':'psql');
 return (args,env)=>cp.spawnSync(exe,['-X','-w','-v','ON_ERROR_STOP=1',...args],{env,encoding:'utf8',timeout:600000,maxBuffer:64e6,windowsHide:true});}
function pgEnv(c){const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)));return {...env,PGHOST:c.host,PGPORT:'5432',PGDATABASE:c.database,PGUSER:c.user,PGPASSWORD:c.password,PGSSLMODE:'require',PGCHANNELBINDING:'require',PGCONNECT_TIMEOUT:'15',PGAPPNAME:'csaladi-penzugyek-03541'};}

async function dbPatch({rollback=false,root=gate.ROOT,backupBase,now,node,fetcher,prompt=ask,secret=secretPrompt,psql,log=console.log}={}){
 const stop=p=>{if(p)throw Error(p);},version=gate.version(root),file=path.join(root,rollback?SQL.rollback:SQL.apply);
 stop(R.nodeProblem(node));
 const b=R.latestBackup(backupBase,now);stop(b.problem);log('PASS: 24 oran beluli, visszaallitassal ellenorzott mentes: '+b.dir);
 if(!rollback){stop(rehearsalProblem(b.dir,root));log('PASS: a javitas probaja ugyanennek a mentesnek a masolatan sikeres volt');
  stop(await liveProblem(version,fetcher));log('PASS: az eles oldalon mar a v'+version+' fut');}
 psql=psql||psqlRunner();
 const c=parseNeonConnection(await secret('Neon main ag Connection string (nem latszik, beillesztes utan Enter): '));log('PASS: a main ag ismert vegpontja'+(c.pooled?' (pooled cim kozvetlenre valtva)':''));c.host=require('./neon-conn.cjs').EXPECTED_HOST;
 const word=rollback?'VISSZAALLITAS':'ADATBAZIS';
 log(rollback?'\nA 03541 javitas visszavonasa: a 6 fuggveny eredeti definicioja all vissza. Adatsor nem valtozik.':'\nMost EGY tranzakcioban 6 szerverfuggveny javul (lasd database/03541-adatvedelem.sql). Adatsor nem valtozik.\nHa barmelyik elteres van, semmi nem modosul.');
 if(await prompt('Folytatashoz ird be: '+word+' : ')!==word){log('STOP: nem tortent modositas.');return {applied:false};}
 const env=pgEnv(c),r=psql(['-f',file],env),out=((r.stdout||'')+'\n'+(r.stderr||'')).replace(/postgres(?:ql)?:\/\/\S+/gi,'<kapcsolat>');
 fs.writeFileSync(path.join(b.dir,(rollback?'ADATBAZIS-03541-VISSZAALLITAS':'ADATBAZIS-03541')+'.log'),out);
 const why=()=>(out.match(/(STOP[^\n]*|ERROR:[^\n]*|FATAL:[^\n]*)/)||[])[1]||r.error?.message||'psql '+r.status,check=()=>psql(['-At','-c',"SELECT to_regclass('finance_private.schema_patch_03541') IS NOT NULL"],env);
 // psql 2 = connection lost, r.error = timeout/kill: the COMMIT may already have happened, so report the real state, never "unchanged".
 if(r.error||r.status===2){const s=check(),now=s.status===0?s.stdout.trim():'';throw Error('Megszakadt kapcsolat ('+why()+'). Az adatbazis most: '+(now==='t'?'a 03541 TELEPITVE van':now==='f'?'a 03541 NINCS telepitve':'nem ellenorizheto')+'. Futtasd ujra ugyanezt a lepest; az ismetles biztonsagos.');}
 if(r.status!==0)throw Error('Az adatbazis nem valtozott: '+why());
 const v=check();
 if(v.status!==0||v.stdout.trim()!==(rollback?'f':'t'))throw Error('Az eredmeny ellenorzese sikertelen. Nezd meg: '+b.dir);
 for(const l of out.split(/\r?\n/))if(/FIGYELEM 03541/.test(l))log(l.replace(/^.*?(FIGYELEM)/,'$1'));
 log(rollback?'PASS: 03541 visszavonva.':'PASS: 03541 telepitve. Visszavonas szukseg eseten: 03-ADATBAZIS.cmd --visszaallitas');
 return {applied:true,dir:b.dir};
}
module.exports={dbPatch,rehearsalProblem,liveProblem,pgEnv,SQL};
if(require.main===module)dbPatch({rollback:process.argv.includes('--visszaallitas')}).then(r=>{process.exitCode=r.applied?0:1;}).catch(e=>{console.error('STOP: '+e.message);process.exitCode=1;});
