'use strict';
// Never connects to an existing cluster. All commands target a new private local test cluster.
// Real PostgreSQL engine + synthetic schema. NOT production/auth-provider integration.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),crypto=require('node:crypto'),{spawnSync,spawn}=require('node:child_process');
const root=path.join(__dirname,'..'),windows=process.platform==='win32';
const {bin:pgBin,share:pgShare,rejected}=require('./local-pg-discovery.cjs').discoverPG();
const exe=n=>n+(windows?'.exe':'');
if(!pgBin){console.error('BLOCKED: Nincs teljes helyi PostgreSQL telepites. '+rejected.join(' | '));console.error('Javitsd a helyi PostgreSQL telepitest, vagy add meg a teljes telepites PG_BIN es szukseg eseten PG_SHARE mappajat. Nincs felhos muvelet.');process.exit(2);}
console.log('PostgreSQL bin: '+pgBin+'; share: '+pgShare);
if(!windows&&process.getuid?.()===0){console.error('BLOCKED: initdb nem futtatható root felhasználóként.');process.exit(2);}
const bin=n=>path.join(pgBin,exe(n));for(const n of ['initdb','pg_ctl','psql','pg_dump','pg_restore','createdb'])if(!fs.existsSync(bin(n))){console.error('BLOCKED: '+n+' hiányzik.');process.exit(2);}
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k)));const temp=fs.mkdtempSync(path.join(os.tmpdir(),'finance-pg-synthetic-'));const data=path.join(temp,'cluster'),pwfile=path.join(temp,'password.txt'),password=crypto.randomBytes(32).toString('hex'),log=path.join(temp,'server.log');fs.writeFileSync(pwfile,password+'\n',{mode:0o600});env.PGPASSWORD=password;env.PGCONNECT_TIMEOUT='5';let started=false,port,assertionsPassed=false;
function run(n,args,timeout=120000){
 // pg_ctl starts a background server. File-backed handles avoid inherited Windows pipe hangs.
 if(n==='pg_ctl'){const output=path.join(temp,'pg_ctl-output.log'),fd=fs.openSync(output,'a');let r;try{r=spawnSync(bin(n),args,{env,timeout,windowsHide:true,stdio:['ignore',fd,fd]});}finally{fs.closeSync(fd);}const details=fs.readFileSync(output,'utf8');if(r.error||r.status!==0){const server=fs.existsSync(log)?fs.readFileSync(log,'utf8').slice(-12000):'No server log';throw Error(n+' failed: '+(r.error?.message||r.status)+'\n'+details.slice(-12000)+'\n'+server);}return details;}
 const r=spawnSync(bin(n),args,{env,encoding:'utf8',timeout,maxBuffer:4*1024*1024,windowsHide:true});if(r.error||r.status!==0)throw Error(n+' failed: '+(r.error?.message||r.stderr||r.stdout||r.status));return r.stdout;
}
function conn(db='postgres'){return ['-h','127.0.0.1','-p',String(port),'-U','finance_qa_local','-d',db];}
function sql(file,db='postgres'){return run('psql',['-X','--no-password',...conn(db),'-v','ON_ERROR_STOP=1','-f',path.join(root,file)]);}
async function startCluster(){
 const output=path.join(temp,'pg_ctl-start.log'),fd=fs.openSync(output,'a');let child;
 try{child=spawn(bin('pg_ctl'),['-D',data,'-l',log,'-o',`-h 127.0.0.1 -p ${port}`,'-W','start'],{env,windowsHide:true,stdio:['ignore',fd,fd]});}finally{fs.closeSync(fd);}
 let failure=null;child.once('error',e=>{failure=e.message;});child.once('exit',code=>{if(code!==0)failure='pg_ctl exit '+code;});child.unref();
 const deadline=Date.now()+120000;const normalize=p=>{const x=path.resolve(p.replace(/\\/g,'/'));return windows?x.toLowerCase():x;};
 while(Date.now()<deadline&&!failure){
  const p=spawnSync(bin('psql'),['-X','--no-password',...conn(),'-At','-v','ON_ERROR_STOP=1','-c',"SELECT current_setting('data_directory')"],{env,encoding:'utf8',timeout:7000,windowsHide:true});
  if(!p.error&&p.status===0&&normalize(p.stdout.trim())===normalize(data)){console.log('PASS: authenticated isolated PostgreSQL server ready on loopback');return;}
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 const read=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8').slice(-12000):'No log';
 // Only the pg_ctl child started above is eligible for termination; never kill another PostgreSQL process.
 if(child.exitCode===null&&!child.killed)child.kill();
 throw Error('PostgreSQL start: '+(failure||'readiness timeout')+'\n'+read(output)+'\n'+read(log));
}

(async()=>{try{port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});run('initdb',['-L',pgShare,'-D',data,'-U','finance_qa_local','--auth=scram-sha-256','--pwfile='+pwfile,'--encoding=UTF8','--no-locale']);fs.rmSync(pwfile,{force:true});await startCluster();started=true;
 console.log(sql('tests/postgres-v03516-fixture.sql'));console.log(sql('database/pending/03513-gmail-store-TEST-ONLY.sql'));console.log(sql('tests/postgres-v03516-assert.sql'));
 const backup=path.join(temp,'synthetic.dump');run('pg_dump',[...conn(),'-Fc','-f',backup]);run('createdb',['-h','127.0.0.1','-p',String(port),'-U','finance_qa_local','finance_restored']);run('pg_restore',[...conn('finance_restored'),'--exit-on-error',backup]);
 const result=run('psql',['-X',...conn('finance_restored'),'-v','ON_ERROR_STOP=1','-At','-c',"SELECT count(*) FROM finance_private.gmail_daily_rows_v03516('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111',(now() AT TIME ZONE 'Europe/Budapest')::date)"]);if(result.trim()!=='21')throw Error('Restored encrypted archive count differs');console.log('PASS: pg_dump + pg_restore, encrypted snapshot 21 rows');
 console.log(sql('database/pending/03513-gmail-store-rollback-TEST-ONLY.sql','finance_restored'));const after=run('psql',['-X',...conn('finance_restored'),'-At','-c',"SELECT count(*) FROM finance_private.gmail_documents_v03513"]);if(after.trim()!=='20')throw Error('Rollback lost archive');console.log('PASS: rollback preserves 20 documents');
 console.log(sql('tests/postgres-v03523-gmail-money-assert.sql')); 
 // Independently exercise the exact live validator shape with fictional money rows, never existing user data.
 run('createdb',['-h','127.0.0.1','-p',String(port),'-U','finance_qa_local','finance_money_qa']);
 const mdb='finance_money_qa';const mq=(file)=>run('psql',['-X','--no-password',...conn(mdb),'-v','ON_ERROR_STOP=1','-c',"SET finance.qa_only='synthetic'",'-f',path.join(root,file)]);
 console.log(sql('tests/postgres-v03522-money-fixture.sql',mdb));console.log(mq('database/pending/03522-money-TEST-ONLY.sql'));console.log(sql('tests/postgres-v03522-money-assert.sql',mdb));
 let refused=false;try{mq('database/pending/03522-money-rollback-TEST-ONLY.sql');}catch(e){if(!e.message.includes('Lossless rollback blocked'))throw e;refused=true;}if(!refused)throw Error('Fractional rollback must stop');
 const verify=run('psql',['-X',...conn(mdb),'-At','-c',"SELECT sum((payload->>'amount')::numeric) FROM finance_private.transactions"]);if(verify.trim()!=='1334.56')throw Error('Decimal data lost');
 const moneyBackup=path.join(temp,'money-synthetic.dump');run('pg_dump',[...conn(mdb),'-Fc','-f',moneyBackup]);run('createdb',['-h','127.0.0.1','-p',String(port),'-U','finance_qa_local','finance_money_restored']);run('pg_restore',[...conn('finance_money_restored'),'--exit-on-error',moneyBackup]);
 const restored=run('psql',['-X',...conn('finance_money_restored'),'-v','ON_ERROR_STOP=1','-At','-c',"SELECT id||':'||(payload->>'amount') FROM finance_private.transactions ORDER BY id"]);if(restored.trim().replace(/\r/g,'')!=='fraction:1234.56\nlegacy:100')throw Error('Restored decimal amounts differ');console.log('PASS: decimal PostgreSQL dump and restore, both exact original amounts');
 // Remove only the known synthetic fractional row, then test lossless rollback of original rows.
 run('psql',['-X',...conn(mdb),'-v','ON_ERROR_STOP=1','-c',"DELETE FROM finance_private.transactions WHERE id='fraction'"]);console.log(mq('database/pending/03522-money-rollback-TEST-ONLY.sql'));
 const old=run('psql',['-X',...conn(mdb),'-At','-c',"SELECT finance_private.valid_transaction(payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD'),'amount',0.01),w.state) FROM finance_private.transactions t JOIN finance_private.workspaces w ON t.workspace_id=w.id"]);if(old.trim()!=='f')throw Error('Original validator not restored');console.log('PASS: exact decimal JSON amounts, legacy data retained, lossless rollback');
 await require('./postgres-03541-local.cjs').check03541({run,conn,root,temp,port});assertionsPassed=true;
}catch(e){console.error('STOP:',e.message);process.exitCode=1;}finally{
 try{
  const {cleanupPrivateCluster}=require('./local-pg-cleanup.cjs');
  await cleanupPrivateCluster({
   mayHaveStarted:started||fs.existsSync(path.join(data,'postmaster.pid')),
   status:()=>{const r=spawnSync(bin('pg_ctl'),['-D',data,'status'],{env,encoding:'utf8',timeout:15000,windowsHide:true});if(r.error)throw r.error;return r.status;},
   stop:()=>run('pg_ctl',['-D',data,'-m','fast','-w','-t','90','stop']),
   portClosed:()=>new Promise(resolve=>{const s=net.createConnection({host:'127.0.0.1',port});const finish=v=>{s.destroy();resolve(v);};s.once('connect',()=>finish(false));s.once('error',e=>finish(e.code==='ECONNREFUSED'));s.setTimeout(1500,()=>finish(false));}),
   remove:()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200})
  });
  console.log('PASS: private PostgreSQL cluster stopped and synthetic directory removed');
  if(assertionsPassed&&!process.exitCode)console.log('POSTGRES_SYNTHETIC_PASS');
 }catch(e){console.error('STOP: local cluster cleanup failed; private synthetic directory retained:',temp,'\n'+e.message);process.exitCode=1;}
}})();
