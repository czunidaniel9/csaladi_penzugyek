'use strict';
// 03541 server fixes on the real repo migration chain: fails before, passes after, exact rollback, all-or-nothing, and
// "the server never refuses a state the app itself accepts" (otherwise a save could be lost).
const fs=require('node:fs'),path=require('node:path');
const CHAIN=['tests/postgres-03541-base.sql','database/014-archival.sql','database/021-secure-release.sql','database/pending/025-history-restore-TEST-ONLY.sql','database/pending/027-remembered-session-TEST-ONLY.sql','database/pending/029-idempotent-daily-restore-TEST-ONLY.sql','database/pending/031-session-binding-TEST-ONLY.sql','database/pending/03513-gmail-store-TEST-ONLY.sql'];
const FNS="('access_role','pending_invites','backup_before_save','full_archive_v025','restore_copy_v025','valid_state')";
async function check03541({run,conn,root,temp,port,user='finance_qa_local'}){
 const psql=(db,args,env)=>run('psql',['-X','--no-password',...conn(db),'-v','ON_ERROR_STOP=1',...args],undefined,env);
 const file=(db,f,rehearsal)=>run('psql',['-X','--no-password',...conn(db),'-v','ON_ERROR_STOP=1',...(rehearsal?['-c',"SET finance.patch_rehearsal='local-copy'"]:[]),'-f',path.join(root,f)]);
 const q=(db,s)=>psql(db,['-At','-c',s]).trim().replace(/\r/g,'');
 const build=db=>{run('createdb',['-h','127.0.0.1','-p',String(port),'-U',user,db]);for(const f of CHAIN)file(db,f);};
 const defs=db=>q(db,`SELECT string_agg(p.proname||':'||md5(pg_get_functiondef(p.oid)),' ' ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace='finance_private'::regnamespace AND p.proname IN ${FNS}`);
 const lines=out=>out.split(/\r?\n/).map(l=>l.match(/(PASS|FAIL) .*/)?.[0]).filter(Boolean);
 build('f03541_orig');build('f03541_patch');
 const before=lines(file('f03541_orig','tests/postgres-03541-assert.sql'));
 if(before.length!==8||before.filter(l=>l.startsWith('FAIL')).length!==7)throw Error('03541 baseline unexpected: '+before.join(' | '));
 console.log('PASS: 03541 javitas elott 7/8 ellenorzes bukik (varhato): '+before.filter(l=>l.startsWith('FAIL')).map(l=>l.split(' ')[1]).join(','));
 let refused=false;try{file('f03541_patch','database/03541-adatvedelem.sql');}catch(e){refused=/0\.35\.22-minor/.test(e.message);}if(!refused)throw Error('03541 must refuse an unknown database marker');
 if(q('f03541_patch',"SELECT to_regclass('finance_private.schema_patch_03541') IS NULL")!=='t')throw Error('refused 03541 left changes');
 file('f03541_patch','database/03541-adatvedelem.sql',true);
 const after=lines(file('f03541_patch','tests/postgres-03541-assert.sql'));
 if(after.length!==8||after.some(l=>l.startsWith('FAIL')))throw Error('03541 after: '+after.join(' | '));
 console.log('PASS: 03541 utan 8/8: '+after.map(l=>l.split(' ')[1]).join(','));
 let twice=false;try{file('f03541_patch','database/03541-adatvedelem.sql',true);}catch(e){twice=/mar telepitve/.test(e.message);}if(!twice)throw Error('03541 second run must stop');
 // Parity: every state the app accepts and the old server accepted must still be accepted.
 const {clientValidator,states}=require('./postgres-03541-parity.cjs'),accepts=clientValidator(),S=states(20000,41),client=S.map(accepts);
 const sf=path.join(temp,'states-03541.sql');fs.writeFileSync(sf,"SELECT string_agg(CASE WHEN finance_private.valid_state(x) THEN '1' ELSE '0' END,'' ORDER BY o) FROM jsonb_array_elements($j03541$"+JSON.stringify(S)+"$j03541$::jsonb) WITH ORDINALITY t(x,o);");
 const judge=db=>run('psql',['-X','--no-password',...conn(db),'-At','-v','ON_ERROR_STOP=1','-f',sf]).trim();
 const oldS=judge('f03541_orig'),newS=judge('f03541_patch');if(oldS.length!==S.length||newS.length!==S.length)throw Error('parity batch size');
 let lost=0,accepted=0,blocked=0,dangerous=0;for(let i=0;i<S.length;i++){if(client[i]&&oldS[i]==='1'){accepted++;if(newS[i]!=='1')lost++;}if(!client[i]&&oldS[i]==='1'){dangerous++;if(newS[i]==='0')blocked++;}}
 if(lost)throw Error('03541 refuses '+lost+' states that the app accepts: saves would fail');if(accepted<500)throw Error('parity sample too small: '+accepted);
 console.log(`PASS: 03541 paritas: ${accepted} alkalmazas altal elfogadott allapot mind mentheto marad; a ${dangerous} olvashatatlan, de korabban elfogadott allapotbol ${blocked} most elutasitva`);
 const orig=defs('f03541_orig');file('f03541_patch','database/03541-adatvedelem-rollback.sql');
 if(defs('f03541_patch')!==orig)throw Error('03541 rollback does not restore the exact definitions');
 if(q('f03541_patch',"SELECT count(*) FROM information_schema.columns WHERE table_schema='finance_private' AND table_name='restore_receipts_v025' AND column_name='restored_revision'")!=='0')throw Error('rollback left column');
 console.log('PASS: 03541 visszaallitas: mind a 6 fuggveny bajtra azonos az eredetivel');
 // The owner's CMD step end to end (gates satisfied by synthetic receipts; database = this local copy; marker as in production).
 psql('f03541_patch',['-c',"CREATE OR REPLACE FUNCTION public.finance_release_status() RETURNS text LANGUAGE sql AS $f$SELECT '0.35.22-minor'::text$f$"]);
 const D=require('../kiadas/db-patch.cjs'),crypto=require('node:crypto'),h=b=>crypto.createHash('sha256').update(b).digest('hex'),bk=path.join(temp,'bk03541','20261209-080000-000');fs.mkdirSync(bk,{recursive:true});fs.writeFileSync(path.join(bk,'main.dump'),'d');
 fs.writeFileSync(path.join(bk,'VISSZAALLITAS-PROBA.json'),JSON.stringify({status:'PASS',backupAt:new Date().toISOString(),sha256:h('d')}));fs.writeFileSync(path.join(bk,'MIGRACIO-PROBA-03541.json'),JSON.stringify({status:'PASS',backupSha256:h('d'),migrationSha256:h(fs.readFileSync(path.join(root,D.SQL.apply)))}));
 const local=(args)=>{try{return {status:0,stdout:run('psql',['-X','--no-password',...conn('f03541_patch'),'-v','ON_ERROR_STOP=1',...args]),stderr:''};}catch(e){return {status:1,stdout:'',stderr:e.message};}};
 const common={root,backupBase:path.dirname(bk),fetcher:async()=>Response.json({version:require('../kiadas/qa-gate.cjs').version(root),edition:'production'}),secret:async()=>'postgresql://neondb_owner:x@'+require('../kiadas/neon-conn.cjs').EXPECTED_HOST+'/neondb',psql:local,log:()=>{}};
 if(!(await D.dbPatch({...common,prompt:async()=>'ADATBAZIS'})).applied)throw Error('db-patch apply');
 const e2e=lines(file('f03541_patch','tests/postgres-03541-assert.sql'));if(e2e.length!==8||e2e.some(l=>l.startsWith('FAIL')))throw Error('03541 via CMD step: '+e2e.join(' | '));
 if(!(await D.dbPatch({...common,rollback:true,prompt:async()=>'VISSZAALLITAS'})).applied||defs('f03541_patch')!==orig)throw Error('db-patch rollback');
 console.log('PASS: 03-ADATBAZIS lepes vegig: telepites 8/8, visszavonas bajtra pontos');
 // 01-MENTES.cmd dry run: the newest dump is restored into a second private cluster and 03541 is rehearsed there.
 const proba=require('../kiadas/restore-proba.cjs'),dumpTo=(db,name)=>{const d=path.join(temp,'bkr03541',name);fs.mkdirSync(d,{recursive:true});run('pg_dump',[...conn(db),'-Fc','-f',path.join(d,'main.dump')]);fs.writeFileSync(path.join(d,'MENTES-EREDMENY.txt'),'\uFEFFPASS: MAIN_LOGICAL_BACKUP_READABLE\r\nUTC: '+new Date().toISOString()+'\r\nSHA256: '+h(fs.readFileSync(path.join(d,'main.dump'))).toUpperCase()+'\r\n');return d;};
 build('f03541_dump');psql('f03541_dump',['-c',"INSERT INTO neon_auth.\"user\"(id,email) VALUES('a0000000-0000-0000-0000-000000000001','a@example.com')",'-c',"INSERT INTO finance_private.workspaces(owner_id,name,mode,state) VALUES('a0000000-0000-0000-0000-000000000001','Csalad','family','{\"version\":1,\"people\":[{\"id\":\"p\",\"name\":\"A\"}],\"accounts\":[]}'),('a0000000-0000-0000-0000-000000000001','Hibas','solo','{\"version\":1,\"people\":[{\"id\":\"p\",\"name\":7}],\"accounts\":[]}')"]);
 const good=await proba.rehearse(dumpTo('f03541_dump','20261209-090000-000'));
 if(good.status!=='PASS'||good.migration.status!=='PASS'||!good.migration.notices.some(n=>/FIGYELEM 03541.*Hibas/.test(n)))throw Error('restore-proba rehearsal: '+JSON.stringify(good.migration));
 psql('f03541_dump',['-c',"CREATE OR REPLACE FUNCTION finance_private.backup_before_save(w uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$ BEGIN RETURN; END $f$"]);
 const bdir=dumpTo('f03541_dump','20261209-100000-000'),bad=await proba.rehearse(bdir);
 if(bad.status!=='PASS'||bad.migration.status!=='STOP'||!/backup_before_save/.test(bad.migration.error)||!/CREATE OR REPLACE FUNCTION/.test(fs.readFileSync(path.join(bdir,'ELES-FUGGVENYEK-03541.sql'),'utf8')))throw Error('restore-proba divergent: '+JSON.stringify(bad.migration));
 if(require('../kiadas/db-patch.cjs').rehearsalProblem(bdir,root)===null)throw Error('db-patch must refuse after a failed rehearsal');
 console.log('PASS: 01-MENTES probafuttatas a visszaallitott mentesen: jo esetben PASS (hibas ter jelezve), eltero definicional STOP + definiciok kimentve, 03-ADATBAZIS letiltva');
 psql('f03541_orig',['-c',"CREATE OR REPLACE FUNCTION finance_private.restore_copy_v025(source_id text, source_revision bigint, n text, m text, s jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$ BEGIN RETURN NULL; END $f$"]);
 const divergent=defs('f03541_orig');let stopped=false;try{file('f03541_orig','database/03541-adatvedelem.sql',true);}catch(e){stopped=/definicioja elter/.test(e.message);}
 if(!stopped||defs('f03541_orig')!==divergent||q('f03541_orig',"SELECT to_regclass('finance_private.schema_patch_03541') IS NULL")!=='t')throw Error('03541 must change nothing when a live definition differs');
 console.log('PASS: 03541 eltero eles definicional STOP, semmi nem valtozik');
 // Live-only guards (the restored rehearsal copy has no marker and no constraints): each must stop with nothing changed.
 const stopsWith=(db,re)=>{let m='';try{file(db,'database/03541-adatvedelem.sql');}catch(e){m=e.message;}if(!re.test(m)||q(db,"SELECT to_regclass('finance_private.schema_patch_03541') IS NULL")!=='t')throw Error('03541 live guard '+re+': '+m.slice(0,300));};
 build('f03541_live');const vh=q('f03541_live',"SELECT md5(pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure))");
 psql('f03541_live',['-c',`CREATE OR REPLACE FUNCTION public.finance_release_status() RETURNS text LANGUAGE sql AS $f$SELECT CASE WHEN md5(pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure))='${vh}' THEN '0.35.22-minor' ELSE 'NOT_READY' END$f$`]);
 stopsWith('f03541_live',/bejelentkezesi jelzo NOT_READY/);
 psql('f03541_live',['-c',"CREATE OR REPLACE FUNCTION public.finance_release_status() RETURNS text LANGUAGE sql AS $f$SELECT '0.35.22-minor'::text$f$",'-c','ALTER TABLE finance_private.restore_receipts_v025 DROP CONSTRAINT restore_receipts_v025_pkey']);
 stopsWith('f03541_live',/nincs \(actor_id,fingerprint\) kulcs/);
 psql('f03541_live',['-c','ALTER TABLE finance_private.restore_receipts_v025 ADD PRIMARY KEY(actor_id,fingerprint)']);file('f03541_live','database/03541-adatvedelem.sql');
 // Duplicate platform_admin rows (no key in an unknown live schema) must not break access_role; foreign audit history must not block the admin export.
 const g=q('f03541_live',`BEGIN; ALTER TABLE finance_private.platform_admin DROP CONSTRAINT platform_admin_pkey;
  INSERT INTO neon_auth."user"(id,email) VALUES('a0000000-0000-0000-0000-0000000000a1','adm@example.com'),('c0000000-0000-0000-0000-0000000000c1','c1@example.com');
  INSERT INTO finance_private.platform_admin VALUES('a0000000-0000-0000-0000-0000000000a1'),('a0000000-0000-0000-0000-0000000000a1');
  INSERT INTO finance_private.workspaces(id,owner_id,name,mode,state) VALUES('a1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000a1','Admin','solo','{"version":1,"people":[{"id":"p","name":"A"}],"accounts":[]}'),('c1000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-0000000000c1','C','solo','{"version":1,"people":[{"id":"p","name":"C"}],"accounts":[]}');
  INSERT INTO finance_private.audit_log(actor,workspace_id,action,detail) SELECT 'c0000000-0000-0000-0000-0000000000c1','c1000000-0000-0000-0000-000000000001','data_changed',jsonb_build_object('revision',n,'upserts',1,'deletes',0,'settings',false) FROM generate_series(1,130000) n;
  SELECT set_config('request.jwt.claims','{"sub":"a0000000-0000-0000-0000-0000000000a1"}',true);
  SELECT finance_private.access_role('c1000000-0000-0000-0000-000000000001')||' '||(SELECT (j->>'foreignOmitted')||' '||jsonb_array_length(j->'spaces') FROM finance_private.full_archive_v025() j); ROLLBACK;`).split('\n').find(l=>/^superadmin|true|false/.test(l));
 if(g!=='superadmin true 1')throw Error('03541 duplicate admin / foreign audit: '+g);
 psql('f03541_live',['-c',"DO $$BEGIN EXECUTE replace(pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure),'return true;','/* later */ return true;'); END$$"]);
 let kept='';try{file('f03541_live','database/03541-adatvedelem-rollback.sql');}catch(e){kept=e.message;}
 if(!/ota ujra megvaltozott/.test(kept)||q('f03541_live',"SELECT position('/* later */' in pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure))>0")!=='t')throw Error('03541 rollback must not undo a later change: '+kept.slice(0,300));
 build('f03541_anchor');psql('f03541_anchor',['-c',"DO $$DECLARE d text:=pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure); BEGIN d:=replace(d,' return true;'||chr(10)||'end',' return s is not null;'||chr(10)||'end'); EXECUTE replace(d,'begin'||chr(10),'begin'||chr(10)||' if s ? ''legacyOk'' then return true; end if;'||chr(10)); END$$"]);
 let dead='';try{file('f03541_anchor','database/03541-adatvedelem.sql',true);}catch(e){dead=e.message;}if(!/onellenorzese sikertelen/.test(dead))throw Error('03541 must stop when the valid_state anchor lands on dead code: '+dead.slice(0,300));
 console.log('PASS: 03541 eles vedelmek: jelzo-valtozas, hianyzo kulcs, hatastalan valid_state hely STOP; dupla admin sor es idegen naplo nem tor; visszaallitas kesobbi modositast nem ir felul');
}
module.exports={check03541,CHAIN};
