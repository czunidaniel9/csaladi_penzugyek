'use strict';
// Proves that the newest 01-MENTES.cmd dump can be restored: private loopback-only throw-away cluster, row counts compared, then deleted.
// Never connects to Neon or to an existing PostgreSQL server.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),crypto=require('node:crypto'),cp=require('node:child_process'),readline=require('node:readline');
const {discoverPG}=require('../tests/local-pg-discovery.cjs'),{cleanupPrivateCluster}=require('../tests/local-pg-cleanup.cjs');
const windows=process.platform==='win32';
function newest(base){const dirs=fs.readdirSync(base,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort();const d=dirs.at(-1);if(!d)throw Error('Nincs mentes: '+base);return path.join(base,d);}
function receipt(dir){const t=fs.readFileSync(path.join(dir,'MENTES-EREDMENY.txt'),'utf8').replace(/^﻿/,'');const at=t.match(/^UTC: (\S+)\s*$/m)?.[1],sha=t.match(/^SHA256: ([0-9a-fA-F]{64})\s*$/m)?.[1]?.toLowerCase();if(!t.startsWith('PASS: MAIN_LOGICAL_BACKUP_READABLE')||!sha||!Number.isFinite(Date.parse(at)))throw Error('A legutobbi mentes nem sikeres: '+dir);const now=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,'main.dump'))).digest('hex');if(now!==sha)throw Error('A mentesfajl ellenorzoosszege elter.');return {at:new Date(at).toISOString(),sha};}
// The pending server fix is first run on this restored copy of the live database: same definitions, same rows.
const MIGRATION=path.join(__dirname,'..','database','03541-adatvedelem.sql'),PATCHED="('access_role','pending_invites','backup_before_save','full_archive_v025','restore_copy_v025','valid_state')";
function rehearse03541({dir,sha,schema,expected,q,file}){
 const out={backupSha256:sha,migrationSha256:crypto.createHash('sha256').update(fs.readFileSync(MIGRATION)).digest('hex'),testedAt:new Date().toISOString()},save=()=>{fs.writeFileSync(path.join(dir,'MIGRACIO-PROBA-03541.json'),JSON.stringify(out,null,2));return out;};
 const one=t=>{const r=q(t);if(r.status!==0)throw Error((r.stderr||'').trim());return r.stdout.trim();};
 try{
  if(one("SELECT to_regclass('"+schema+".schema_patch_03541') IS NOT NULL")==='t')return save(Object.assign(out,{status:'ALREADY_APPLIED'}));
  one('CREATE SCHEMA IF NOT EXISTS neon_auth');one('CREATE TABLE IF NOT EXISTS neon_auth."user"(id uuid PRIMARY KEY,email text,"emailVerified" boolean)');
  const r=file(MIGRATION,["SET finance.patch_rehearsal='local-copy'"]),log=((r.stdout||'')+'\n'+(r.stderr||'')).split(/\r?\n/);
  out.notices=log.map(l=>l.match(/(PASS 03541.*|FIGYELEM 03541.*)/)?.[1]).filter(Boolean);
  if(r.status!==0){out.status='STOP';out.error=log.map(l=>l.match(/(STOP 03541.*|ERROR:.*)/)?.[1]).filter(Boolean)[0]||'ismeretlen hiba';
   try{fs.writeFileSync(path.join(dir,'ELES-FUGGVENYEK-03541.sql'),one("SELECT string_agg(pg_get_functiondef(p.oid),E'\\n\\n' ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace='"+schema+"'::regnamespace AND p.proname IN "+PATCHED));}catch{}
   return save(out);}
  const changed=Object.keys(expected).filter(t=>Number(one('SELECT count(*) FROM '+t))!==expected[t]);
  if(changed.length)return save(Object.assign(out,{status:'STOP',error:'Sorszam valtozott: '+changed.join(', ')}));
  return save(Object.assign(out,{status:'PASS'}));
 }catch(e){return save(Object.assign(out,{status:'STOP',error:e.message.slice(0,500)}));}
}
async function rehearse(dir,{schema='finance_private',pg=discoverPG()}={}){
 if(!pg.bin)throw Error('Nincs teljes helyi PostgreSQL. Elobb: 00-INDITAS.cmd. '+pg.rejected.join(' | '));
 if(!windows&&process.getuid?.()===0)throw Error('A proba nem futtathato root felhasznalokent.');
 const {at,sha}=receipt(dir),dump=path.join(dir,'main.dump'),bin=n=>path.join(pg.bin,n+(windows?'.exe':''));
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'finance-restore-')),data=path.join(temp,'cluster'),pw=path.join(temp,'pw'),password=crypto.randomBytes(32).toString('hex'),log=path.join(temp,'server.log');
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k))),PGPASSWORD:password,PGCONNECT_TIMEOUT:'5'};let port;
 const run=(n,args,ok=[0])=>{const r=cp.spawnSync(bin(n),args,{env,encoding:'utf8',timeout:600000,maxBuffer:64e6,windowsHide:true});if(r.error||!ok.includes(r.status))throw Error(n+': '+(r.error?.message||r.stderr||r.status));return r;};
 // pg_ctl leaves a server behind: file handles instead of pipes, otherwise Windows waits forever.
 const ctl=args=>{const fd=fs.openSync(path.join(temp,'ctl.log'),'a');try{return cp.spawnSync(bin('pg_ctl'),['-D',data,...args],{env,stdio:['ignore',fd,fd],timeout:120000,windowsHide:true});}finally{fs.closeSync(fd);}};
 const conn=db=>['-h','127.0.0.1','-p',String(port),'-U','restore_test','-d',db];
 try{
  port=await new Promise((res,rej)=>{const s=net.createServer();s.once('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
  fs.writeFileSync(pw,password+'\n',{mode:0o600});run('initdb',['-L',pg.share,'-D',data,'-U','restore_test','--auth=scram-sha-256','--pwfile='+pw,'--encoding=UTF8','--no-locale']);fs.rmSync(pw);
  // Same start procedure as the synthetic PostgreSQL test that is already proven on Windows: detached start, then authenticated polling.
  const fd=fs.openSync(path.join(temp,'ctl.log'),'a');let failure=null;try{const c=cp.spawn(bin('pg_ctl'),['-D',data,'-l',log,'-o',`-h 127.0.0.1 -p ${port}${windows?'':' -k '+temp}`,'-W','start'],{env,windowsHide:true,stdio:['ignore',fd,fd]});c.once('error',e=>{failure=e.message;});c.once('exit',code=>{if(code!==0)failure='pg_ctl exit '+code;});c.unref();}finally{fs.closeSync(fd);}
  const same=p=>{const x=path.resolve(p.trim().replace(/\\/g,'/'));return windows?x.toLowerCase():x;},deadline=Date.now()+120000;let up=false;
  while(!up&&!failure&&Date.now()<deadline){const q=cp.spawnSync(bin('psql'),['-X','-w',...conn('postgres'),'-At','-c',"SELECT current_setting('data_directory')"],{env,encoding:'utf8',timeout:7000,windowsHide:true});up=q.status===0&&same(q.stdout)===same(data);if(!up)await new Promise(r=>setTimeout(r,500));}
  if(!up)throw Error('A helyi probaszerver nem indult el: '+(failure||'idotullepes')+'\n'+(fs.existsSync(log)?fs.readFileSync(log,'utf8').slice(-3000):''));
  run('psql',['-X','-w',...conn('postgres'),'-v','ON_ERROR_STOP=1','-c','CREATE DATABASE restored']);run('psql',['-X','-w',...conn('restored'),'-v','ON_ERROR_STOP=1','-c','CREATE SCHEMA '+schema]);
  // Neon-only roles, grants and extensions do not exist locally; the proof is that every application row comes back.
  const r=run('pg_restore',['-w',...conn('restored'),'--no-owner','--no-acl','-n',schema,'--section=pre-data','--section=data',dump],[0,1]);
  const expected={},child=cp.spawn(bin('pg_restore'),['--data-only','-n',schema,'-f','-',dump],{env,stdio:['ignore','pipe','inherit'],windowsHide:true}),closed=new Promise((res,rej)=>{child.once('error',rej);child.once('close',res);});let table=null;
  for await(const line of readline.createInterface({input:child.stdout,crlfDelay:Infinity})){if(table){if(line==='\\.')table=null;else expected[table]++;continue;}const m=line.match(/^COPY (\S+) \(.*\) FROM stdin;$/);if(m)expected[table=m[1]]=0;}
  if(await closed!==0)throw Error('A mentes nem olvashato ki teljesen.');
  for(const t of ['workspaces','transactions'])if(!(schema+'.'+t in expected))throw Error('A mentesbol hianyzik: '+t);
  const restored={};for(const t of Object.keys(expected)){const q=cp.spawnSync(bin('psql'),['-X','-w',...conn('restored'),'-At','-v','ON_ERROR_STOP=1','-c','SELECT count(*) FROM '+t],{env,encoding:'utf8',windowsHide:true});restored[t]=q.status===0?Number(q.stdout.trim()):null;}
  const bad=Object.keys(expected).filter(t=>expected[t]!==restored[t]);if(bad.length)throw Error('Elter a visszaallitott sorok szama: '+bad.map(t=>t+' '+restored[t]+'/'+expected[t]).join(', ')+'\n'+r.stderr.slice(0,3000));
  const result={status:'PASS',backupAt:at,testedAt:new Date().toISOString(),sha256:sha,tables:restored};fs.writeFileSync(path.join(dir,'VISSZAALLITAS-PROBA.json'),JSON.stringify(result,null,2));
  result.migration=rehearse03541({dir,sha,schema,expected,q:sqlText=>cp.spawnSync(bin('psql'),['-X','-w',...conn('restored'),'-At','-v','ON_ERROR_STOP=1','-c',sqlText],{env,encoding:'utf8',windowsHide:true,maxBuffer:64e6}),file:(f,pre)=>cp.spawnSync(bin('psql'),['-X','-w',...conn('restored'),'-v','ON_ERROR_STOP=1',...pre.flatMap(c=>['-c',c]),'-f',f],{env,encoding:'utf8',windowsHide:true,maxBuffer:64e6})});
  return result;
 }finally{
  await cleanupPrivateCluster({mayHaveStarted:fs.existsSync(path.join(data,'postmaster.pid')),status:()=>ctl(['status']).status,stop:()=>{if(ctl(['-m','fast','-w','-t','90','stop']).status!==0)throw Error('pg_ctl stop');},portClosed:()=>new Promise(res=>{const s=net.createConnection({host:'127.0.0.1',port});const end=v=>{s.destroy();res(v);};s.once('connect',()=>end(false));s.once('error',e=>end(e.code==='ECONNREFUSED'));s.setTimeout(1500,()=>end(false));}),remove:()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200})});
 }
}
module.exports={newest,receipt,rehearse,rehearse03541,MIGRATION};
if(require.main===module)(async()=>{const dir=newest(process.argv[2]||path.join(process.env.LOCALAPPDATA||os.homedir(),'Penzugyek_Biztonsagi_Mentes'));console.log('Visszaallitasi proba, csak helyben: '+dir);const r=await rehearse(dir);console.log('PASS: visszaallitva '+Object.keys(r.tables).length+' tabla; penzugyi ter: '+r.tables['finance_private.workspaces']+', tetel: '+r.tables['finance_private.transactions']+'. Vesd ossze az alkalmazassal.');const m=r.migration;if(m.status==='PASS')console.log('PASS: a 03541 szerverjavitas probaja a mentes masolatan sikeres.'+(m.notices.some(n=>n.startsWith('FIGYELEM'))?'\n'+m.notices.filter(n=>n.startsWith('FIGYELEM')).join('\n'):''));else if(m.status==='ALREADY_APPLIED')console.log('INFO: a 03541 mar telepitve van az eles adatbazisban.');else console.log('FIGYELEM: a 03541 szerverjavitas az eles adatbazisra igy nem alkalmazhato: '+m.error+'\nA mentes ettol ervenyes. Kuldd el: '+path.join(dir,'ELES-FUGGVENYEK-03541.sql')+' (csak fuggvenydefiniciok, adat nincs benne).');})().catch(e=>{console.error('STOP: '+e.message);process.exitCode=1;});
