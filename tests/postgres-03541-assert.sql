-- Behaviour of the six 03541 fixes on a disposable local database built from the repo migrations. Prints one PASS/FAIL line per check.
\set ON_ERROR_STOP on
SET client_min_messages=notice;
DO $t$
DECLARE A uuid:='a0000000-0000-0000-0000-000000000001'; B uuid:='b0000000-0000-0000-0000-000000000002'; C uuid:='c0000000-0000-0000-0000-000000000003';
 st jsonb:='{"version":1,"people":[{"id":"p","name":"Anna"}],"accounts":[{"id":"c","owner":"p","name":"Kassza","kind":"cash","opening":0}],"transactions":[]}';
 sa uuid; sb uuid; sc uuid; r text; j jsonb; id1 uuid; id2 uuid; id3 uuid; n int; d0 date:=(now() AT TIME ZONE 'Europe/Budapest')::date; tx jsonb;
 ok boolean; res text:='';
BEGIN
 INSERT INTO neon_auth."user"(id,email) VALUES(A,'a@example.com'),(B,'b@example.com'),(C,'c@example.com');
 INSERT INTO finance_private.platform_admin VALUES(A);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',A)::text,true); sa:=finance_private.create_space('A tere','solo',st);
 PERFORM set_config('request.jwt.claims',json_build_object('sub',B)::text,true); sb:=finance_private.create_space('B tere','solo',st);
 -- 1 invited admin gets the member role
 INSERT INTO finance_private.members VALUES(sb,A,'editor');
 PERFORM set_config('request.jwt.claims',json_build_object('sub',A)::text,true); r:=finance_private.access_role(sb);
 res:=res||format('%s 1 meghivott admin szerkesztoi jogot kap (%s)',CASE WHEN r='editor' THEN 'PASS' ELSE 'FAIL' END,r)||E'\n'; RAISE NOTICE '% 1 meghivott admin szerkesztoi jogot kap (%)',CASE WHEN r='editor' THEN 'PASS' ELSE 'FAIL' END,r;
 r:=finance_private.access_role(sa); IF r<>'owner' THEN res:=res||format('FAIL 1b tulajdonos szerepe %s',r)||E'\n'; RAISE NOTICE 'FAIL 1b tulajdonos szerepe %',r; END IF;
 -- 2 invite names its sender, max 10
 PERFORM set_config('request.jwt.claims',json_build_object('sub',B)::text,true);
 FOR n IN 1..12 LOOP INSERT INTO finance_private.workspaces(owner_id,name,mode,state) VALUES(B,'Meghivo '||n,'solo',st-'transactions') RETURNING id INTO id1; INSERT INTO finance_private.invites(workspace_id,email,role) VALUES(id1,'c@example.com','viewer'); END LOOP;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',C)::text,true); j:=finance_private.pending_invites();
 res:=res||format('%s 2 meghivo kuldoje latszik, legfeljebb 10 (%s db, kuldo %s)',CASE WHEN jsonb_array_length(j)=10 AND j->0->>'from'='b@example.com' THEN 'PASS' ELSE 'FAIL' END,jsonb_array_length(j),j->0->>'from')||E'\n'; RAISE NOTICE '% 2 meghivo kuldoje latszik, legfeljebb 10 (% db, kuldo %)',CASE WHEN jsonb_array_length(j)=10 AND j->0->>'from'='b@example.com' THEN 'PASS' ELSE 'FAIL' END,jsonb_array_length(j),j->0->>'from';
 -- 3a retention keeps the last good backups when oversized days happen
 PERFORM set_config('request.jwt.claims',json_build_object('sub',A)::text,true);
 INSERT INTO finance_private.workspace_snapshots(workspace_id,backup_day,revision,ciphertext,status) VALUES(sa,d0-5,0,'\x00','ready'),(sa,d0-4,0,'\x00','ready'),(sa,d0-3,0,'\x00','ready');
 INSERT INTO finance_private.workspace_snapshots(workspace_id,backup_day,revision,status) VALUES(sa,d0-2,0,'too_large'),(sa,d0-1,0,'too_large');
 PERFORM finance_private.backup_before_save(sa);
 SELECT count(*) INTO n FROM finance_private.workspace_snapshots WHERE workspace_id=sa AND status='ready';
 res:=res||format('%s 3a tul nagy napok utan is megmarad 3 jo automatikus mentes (%s db)',CASE WHEN n=3 THEN 'PASS' ELSE 'FAIL' END,n)||E'\n'; RAISE NOTICE '% 3a tul nagy napok utan is megmarad 3 jo automatikus mentes (% db)',CASE WHEN n=3 THEN 'PASS' ELSE 'FAIL' END,n;
 -- 3b a 6 MB space is backed up again
 INSERT INTO finance_private.transactions(workspace_id,id,day,payload) SELECT sa,'big'||g,d0,jsonb_build_object('type','expense','name','x','amount',1,'status','paid','fixed',false,'category','x','note',repeat('n',2000),'from','c','to',null) FROM generate_series(1,3000) g;
 DELETE FROM finance_private.workspace_snapshots WHERE workspace_id=sa AND backup_day=d0; PERFORM finance_private.backup_before_save(sa);
 SELECT status INTO r FROM finance_private.workspace_snapshots WHERE workspace_id=sa AND backup_day=d0;
 res:=res||format('%s 3b 6 MB-os ter automatikus mentese elkeszul (%s)',CASE WHEN r='ready' THEN 'PASS' ELSE 'FAIL' END,r)||E'\n'; RAISE NOTICE '% 3b 6 MB-os ter automatikus mentese elkeszul (%)',CASE WHEN r='ready' THEN 'PASS' ELSE 'FAIL' END,r;
 DELETE FROM finance_private.transactions WHERE workspace_id=sa AND id LIKE 'big%';
 -- 4 another user's 21 MB does not break the admin's full backup
 INSERT INTO finance_private.workspaces(owner_id,name,mode,state) VALUES(C,'C nagy tere','solo',st-'transactions') RETURNING id INTO sc;
 INSERT INTO finance_private.transactions(workspace_id,id,day,payload) SELECT sc,'big'||g,d0,jsonb_build_object('type','expense','name','x','amount',1,'status','paid','fixed',false,'category','x','note',repeat('n',2000),'from','c','to',null) FROM generate_series(1,10500) g;
 BEGIN j:=finance_private.full_archive_v025(); r:=CASE WHEN (j->>'foreignOmitted')::boolean AND EXISTS(SELECT 1 FROM jsonb_array_elements(j->'spaces') x WHERE x->>'id'=sa::text) AND EXISTS(SELECT 1 FROM jsonb_array_elements(j->'spaces') x WHERE x->>'id'=sb::text) AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j->'spaces') x WHERE x->>'id'=sc::text) THEN 'PASS' ELSE 'FAIL' END;
 EXCEPTION WHEN others THEN r:='FAIL'; j:=jsonb_build_object('error',SQLERRM); END;
 res:=res||format('%s 4 admin teljes mentese elkeszul idegen 21 MB mellett (%s)',r,coalesce(j->>'error','foreignOmitted='||(j->>'foreignOmitted')))||E'\n'; RAISE NOTICE '% 4 admin teljes mentese elkeszul idegen 21 MB mellett (%)',r,coalesce(j->>'error','foreignOmitted='||(j->>'foreignOmitted'));
 DELETE FROM finance_private.transactions WHERE workspace_id=sc AND id LIKE 'big%';
 j:=finance_private.full_archive_v025(); IF (j->>'foreignOmitted')::boolean IS NOT FALSE AND j ? 'foreignOmitted' THEN RAISE NOTICE 'FAIL 4b kis adatnal kimaradtak idegen terek'; END IF;
 -- 5 a backup can be restored again after its copy was edited or trashed; an untouched retry is reused
 tx:=jsonb_build_array(jsonb_build_object('id','t1','date','2026-12-01','type','expense','name','Tej','amount',500,'status','paid','fixed',false,'category','Élelmiszer','note','','from','c','to',null));
 j:=finance_private.restore_copy_v025('src',3,'Minta','solo',(st-'transactions')||jsonb_build_object('transactions',tx)); id1:=(j->>'id')::uuid;
 j:=finance_private.restore_copy_v025('src',3,'Minta','solo',(st-'transactions')||jsonb_build_object('transactions',tx));
 ok:=(j->>'id')::uuid=id1 AND (j->>'reused')::boolean;
 UPDATE finance_private.workspaces SET revision=revision+1 WHERE id=id1;
 j:=finance_private.restore_copy_v025('src',3,'Minta','solo',(st-'transactions')||jsonb_build_object('transactions',tx)); id2:=(j->>'id')::uuid;
 UPDATE finance_private.workspaces SET archived_at=now() WHERE id=id2;
 j:=finance_private.restore_copy_v025('src',3,'Minta','solo',(st-'transactions')||jsonb_build_object('transactions',tx)); id3:=(j->>'id')::uuid;
 SELECT count(*) INTO n FROM finance_private.transactions WHERE workspace_id=id3;
 res:=res||format('%s 5 mentes ujra visszaallithato szerkesztett/torolt masolat utan (ujrahasznalas %s, uj masolatok %s, tetel %s)',CASE WHEN ok AND id2<>id1 AND id3 NOT IN(id1,id2) AND n=1 THEN 'PASS' ELSE 'FAIL' END,ok,(id2<>id1)::text||'/'||(id3 NOT IN(id1,id2))::text,n)||E'\n'; RAISE NOTICE '% 5 mentes ujra visszaallithato szerkesztett/torolt masolat utan (ujrahasznalas %, uj masolatok %, tetel %)',CASE WHEN ok AND id2<>id1 AND id3 NOT IN(id1,id2) AND n=1 THEN 'PASS' ELSE 'FAIL' END,ok,(id2<>id1)::text||'/'||(id3 NOT IN(id1,id2))::text,n;
 -- 6 the server refuses states the app cannot open; valid app states still pass
 ok:=finance_private.valid_state('{"version":1,"people":[{"id":"p","name":"Anna"}],"accounts":[],"categories":{"income":["Fizetés"],"fixed":["Rezsi"],"variable":["Élelmiszer"],"saving":["Tartalék"]},"planning":{"budgets":[],"goals":[],"rules":[]},"assets":[]}')
  AND finance_private.valid_state(st-'transactions');
 res:=res||format('%s 6a ervenyes alkalmazasallapot tovabbra is mentheto',CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END)||E'\n'; RAISE NOTICE '% 6a ervenyes alkalmazasallapot tovabbra is mentheto',CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END;
 SELECT count(*) INTO n FROM (VALUES('{"version":1,"people":[{"id":"p","name":7}],"accounts":[]}'::jsonb),('{"version":1,"people":[{"id":"p","name":"A"}],"accounts":[],"planning":0}'),('{"version":1,"people":[{"id":"p","name":"A"}],"accounts":[],"categories":{"income":[]}}'),('{"version":1,"people":[{"id":"p","name":"A"}],"accounts":[],"assets":{}}'),('{"version":1,"people":[{"id":1,"name":"A"}],"accounts":[]}'),('{"version":1,"people":[{"id":"p","name":"A"}],"accounts":[],"categories":null}')) v(s) WHERE finance_private.valid_state(s);
 res:=res||format('%s 6b olvashatatlan allapotot a szerver elutasit (%s atment a 6-bol)',CASE WHEN n=0 THEN 'PASS' ELSE 'FAIL' END,n)||E'\n'; RAISE NOTICE '% 6b olvashatatlan allapotot a szerver elutasit (% atment a 6-bol)',CASE WHEN n=0 THEN 'PASS' ELSE 'FAIL' END,n;
 RAISE EXCEPTION 'ROLLBACK-TEST-DATA';
EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ROLLBACK-TEST-DATA' THEN RAISE; END IF; PERFORM set_config('qa.result03541',res,false);
END $t$;
SELECT current_setting('qa.result03541');
