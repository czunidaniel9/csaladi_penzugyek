'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const D=require('../kiadas/db-patch.cjs'),{parseNeonConnection:parse,EXPECTED_HOST:H}=require('../kiadas/neon-conn.cjs'),gate=require('../kiadas/qa-gate.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),URL0='postgresql://neondb_owner:pa%40ss@'+H+'/neondb?sslmode=require';
test('connection string: same accept/refuse rules as the backup step',()=>{const pool=H.replace(/^([^.]+)\./,'$1-pooler.');for(const v of [URL0,"psql '"+URL0+"'",'DATABASE_URL="'+URL0+'"',URL0.replace('/neondb?',':5432/neondb?')]){const r=parse(v);a.equal(r.password,'pa@ss');a.equal(r.pooled,false);}a.equal(parse(URL0.replace(H,pool)).pooled,true);for(const v of ['postgresql://u:p@wrong.neon.tech/neondb','postgresql://u:p@'+H+':1234/neondb','postgresql://u:p@'+H+'/host%3Devil','postgresql://u:p%zz@'+H+'/neondb','x'])a.throws(()=>parse(v));});
function world(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'finance-dbpatch-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const dir=path.join(tmp,'bk','20261209-080000-000');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'main.dump'),'dump');
 fs.writeFileSync(path.join(dir,'VISSZAALLITAS-PROBA.json'),JSON.stringify({status:'PASS',backupAt:new Date().toISOString(),sha256:sha('dump')}));
 const mig=o=>fs.writeFileSync(path.join(dir,'MIGRACIO-PROBA-03541.json'),JSON.stringify({status:'PASS',backupSha256:sha('dump'),migrationSha256:sha(fs.readFileSync(path.join(gate.ROOT,D.SQL.apply))),...o}));mig();
 const calls=[],asked=[],lines=[],answers=['ADATBAZIS'];
 const psql=(args,env)=>{calls.push({args,env});if(args[0]==='-f')return {status:0,stdout:'DO\n',stderr:'NOTICE:  FIGYELEM 03541: mar most is hibas allapotu ter(ek): x\nNOTICE:  PASS 03541'};return {status:0,stdout:args.join(' ').includes('to_regclass')?(o.verify||'t\n'):'',stderr:''};};
 const o={backupBase:path.join(tmp,'bk'),node:'22.13.0',fetcher:async()=>Response.json({version:gate.version(),edition:'production'}),prompt:async q=>{asked.push(q);return answers.shift();},secret:async()=>{asked.push('secret');return URL0;},psql,log:s=>lines.push(s)};
 return {dir,mig,calls,asked,lines,answers,o};
}
test('all gates pass: one transaction file, TLS + channel binding, read-write, result verified, no secret in the log',async t=>{const x=world(t);const r=await D.dbPatch(x.o);a.equal(r.applied,true);const f=x.calls.filter(c=>c.args[0]==='-f');a.equal(f.length,1);a.ok(f[0].args[1].endsWith('03541-adatvedelem.sql'));const e=f[0].env;a.equal(e.PGHOST,H);a.equal(e.PGSSLMODE,'require');a.equal(e.PGCHANNELBINDING,'require');a.equal(e.PGPASSWORD,'pa@ss');a.equal(e.PGOPTIONS,undefined);a.ok(x.calls.some(c=>c.args.join(' ').includes('schema_patch_03541')));const logf=fs.readFileSync(path.join(x.dir,'ADATBAZIS-03541.log'),'utf8');a.ok(!logf.includes('pa@ss')&&!logf.includes('pa%40ss'));a.ok(x.lines.some(l=>l.startsWith('FIGYELEM 03541')));});
test('pooled address is switched to the direct endpoint',async t=>{const x=world(t);x.o.secret=async()=>URL0.replace(H,H.replace(/^([^.]+)\./,'$1-pooler.'));await D.dbPatch(x.o);a.equal(x.calls[0].env.PGHOST,H);});
const stops={
 'no backup':x=>fs.rmSync(path.dirname(x.dir),{recursive:true}),
 'stale backup':x=>fs.writeFileSync(path.join(x.dir,'VISSZAALLITAS-PROBA.json'),JSON.stringify({status:'PASS',backupAt:new Date(Date.now()-25*3600e3).toISOString(),sha256:sha('dump')})),
 'no dry run':x=>fs.rmSync(path.join(x.dir,'MIGRACIO-PROBA-03541.json')),
 'dry run failed':x=>x.mig({status:'STOP',error:'definicioja elter'}),
 'already applied':x=>x.mig({status:'ALREADY_APPLIED'}),
 'dry run on another backup':x=>x.mig({backupSha256:sha('other')}),
 'SQL changed after dry run':x=>x.mig({migrationSha256:sha('old sql')}),
 'old frontend still live':x=>{x.o.fetcher=async()=>Response.json({version:'0.35.24',edition:'production'});},
 'site unreachable':x=>{x.o.fetcher=async()=>{throw Error('offline');};},
 'old Node':x=>{x.o.node='20.0.0';},
 'foreign database endpoint':x=>{x.o.secret=async()=>'postgresql://u:p@ep-other.neon.tech/neondb';}
};
for(const [name,breakIt] of Object.entries(stops))test('stops before touching the database: '+name,async t=>{const x=world(t);breakIt(x);await a.rejects(D.dbPatch(x.o));a.equal(x.calls.length,0);if(name!=='foreign database endpoint')a.ok(!x.asked.includes('secret'));});
test('wrong confirmation word: nothing is sent to the database',async t=>{for(const w of ['adatbazis','','IGEN']){const x=world(t);x.answers.splice(0,1,w);const r=await D.dbPatch(x.o);a.equal(r.applied,false);a.equal(x.calls.length,0);}});
test('a failing transaction is reported as "nothing changed"',async t=>{const x=world(t);x.o.psql=(args)=>{x.calls.push(args);return {status:3,stdout:'',stderr:'ERROR:  STOP 03541: az eles finance_private.valid_state(jsonb) definicioja elter'};};await a.rejects(D.dbPatch(x.o),/nem valtozott: .*STOP 03541/);});
test('result is verified after the transaction',async t=>{const x=world(t);const base=x.o.psql;x.o.psql=(args,env)=>args[0]==='-f'?base(args,env):{status:0,stdout:'f\n',stderr:''};await a.rejects(D.dbPatch(x.o),/ellenorzese sikertelen/);});
test('rollback: needs only a fresh verified backup and VISSZAALLITAS; runs the rollback file',async t=>{const x=world(t);fs.rmSync(path.join(x.dir,'MIGRACIO-PROBA-03541.json'));x.o.fetcher=async()=>{throw Error('not needed');};x.answers.splice(0,1,'VISSZAALLITAS');const base=x.o.psql;x.o.psql=(args,env)=>args[0]==='-f'?base(args,env):{status:0,stdout:'f\n',stderr:''};const r=await D.dbPatch({...x.o,rollback:true});a.equal(r.applied,true);a.ok(x.calls.find(c=>c.args[0]==='-f').args[1].endsWith('03541-adatvedelem-rollback.sql'));});
test('lost connection or timeout during the transaction: the real state is reported, never "nothing changed"',async t=>{for(const [fail,state,expect] of [[{status:2},'t\n',/TELEPITVE van/],[{status:null,error:Error('spawnSync psql ETIMEDOUT')},'f\n',/NINCS telepitve/],[{status:2},null,/nem ellenorizheto/]]){const x=world(t);x.o.psql=(args,env)=>{x.calls.push({args,env});if(args[0]==='-f')return {stdout:'',stderr:'connection to server was lost',...fail};return state===null?{status:2,stdout:'',stderr:'x'}:{status:0,stdout:state,stderr:''};};const e=await D.dbPatch(x.o).then(()=>null,e=>e);a.ok(e&&expect.test(e.message)&&!/nem valtozott/.test(e.message),e?.message);a.equal(x.calls.filter(c=>c.args[0]==='-f').length,1);}});
