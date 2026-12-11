-- v0.35.41 server fixes. One transaction; changes nothing unless every expected line is found exactly once in the LIVE definition.
-- Run only after 01-MENTES.cmd (verified backup) and after the v0.35.41 frontend is live. Undo: database/03541-adatvedelem-rollback.sql
-- 1 access_role: an invited member's own role wins over the read-only platform-admin view.
-- 2 pending_invites: the invite names its sender (owner e-mail); at most 10 shown.
-- 3 backup_before_save: oversized days no longer push out the last good automatic backups; limit 5 MB -> 20 MB.
-- 4 full_archive_v025: other users' data volume (spaces or audit history) can no longer disable the administrator's own full backup; they are left out only when the complete export does not fit.
-- 5 restore_copy_v025: a backup can be restored again after the first copy was edited or deleted.
-- 6 valid_state: types the app itself requires (names, categories, planning, assets) are enforced server-side, so an editor cannot make a space unopenable.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='10s';
DO $patch$
DECLARE
 patches jsonb:=jsonb_build_array(
  jsonb_build_array('finance_private.access_role(uuid)',
   $a$WHEN EXISTS(SELECT 1 FROM finance_private.platform_admin a WHERE a.user_id=finance_private.actor()) THEN 'superadmin'$a$,'',
   $a$ELSE (SELECT m.role FROM finance_private.members m WHERE m.workspace_id=w AND m.user_id=finance_private.actor()) END$a$,
   $a$ELSE coalesce((SELECT m.role FROM finance_private.members m WHERE m.workspace_id=w AND m.user_id=finance_private.actor()),(SELECT 'superadmin'::text WHERE EXISTS(SELECT 1 FROM finance_private.platform_admin a WHERE a.user_id=finance_private.actor()))) END$a$),
  jsonb_build_array('finance_private.pending_invites()',
   $a$SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',w.name,'role',i.role)),'[]'::jsonb) FROM finance_private.invites i JOIN finance_private.workspaces w ON w.id=i.workspace_id JOIN neon_auth."user" u ON u.id=finance_private.actor() AND u."emailVerified" IS TRUE AND lower(u.email)=i.email WHERE i.expires_at>now() AND w.archived_at IS NULL$a$,
   $a$SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.name,'role',q.role,'from',q.sender)),'[]'::jsonb) FROM (SELECT i.id,w.name,i.role,o.email AS sender FROM finance_private.invites i JOIN finance_private.workspaces w ON w.id=i.workspace_id LEFT JOIN neon_auth."user" o ON o.id=w.owner_id JOIN neon_auth."user" u ON u.id=finance_private.actor() AND u."emailVerified" IS TRUE AND lower(u.email)=i.email WHERE i.expires_at>now() AND w.archived_at IS NULL ORDER BY i.expires_at DESC LIMIT 10) q$a$),
  jsonb_build_array('finance_private.backup_before_save(uuid)',
   $a$IF octet_length(raw)>5000000 THEN$a$,$a$IF octet_length(raw)>20000000 THEN$a$,
   $a$DELETE FROM finance_private.workspace_snapshots s WHERE s.workspace_id=w AND s.backup_day NOT IN(SELECT z.backup_day FROM finance_private.workspace_snapshots z WHERE z.workspace_id=w ORDER BY z.backup_day DESC LIMIT 3);$a$,
   $a$DELETE FROM finance_private.workspace_snapshots s WHERE s.workspace_id=w AND s.backup_day<>day0 AND (s.status<>'ready' OR s.backup_day NOT IN(SELECT z.backup_day FROM finance_private.workspace_snapshots z WHERE z.workspace_id=w AND z.status='ready' ORDER BY z.backup_day DESC LIMIT 3));$a$),
  jsonb_build_array('finance_private.full_archive_v025()',
   $a$DECLARE a uuid:=finance_private.actor(); is_admin boolean; result jsonb;$a$,$a$DECLARE a uuid:=finance_private.actor(); is_admin boolean; with_foreign boolean:=true; result jsonb;$a$,
   $a$is_admin:=EXISTS(SELECT 1 FROM finance_private.platform_admin pa WHERE pa.user_id=a);$a$,
   $a$is_admin:=EXISTS(SELECT 1 FROM finance_private.platform_admin pa WHERE pa.user_id=a); <<archive_pass>> LOOP$a$,
   $a$WHERE (w.archived_at IS NULL AND finance_private.access_role(w.id) IS NOT NULL)$a$,
   $a$WHERE (with_foreign OR w.owner_id=a OR EXISTS(SELECT 1 FROM finance_private.members m WHERE m.workspace_id=w.id AND m.user_id=a)) AND ((w.archived_at IS NULL AND finance_private.access_role(w.id) IS NOT NULL)$a$,
   $a$OR (w.archived_at IS NOT NULL AND (w.owner_id=a OR is_admin))$a$,$a$OR (w.archived_at IS NOT NULL AND (w.owner_id=a OR is_admin)))$a$,
   $a$'scope','authorized-history','exportedAt'$a$,$a$'scope','authorized-history','foreignOmitted',NOT with_foreign,'exportedAt'$a$,
   $a$IF octet_length(result::text)>20*1024*1024 THEN$a$,
   $a$EXIT archive_pass WHEN octet_length(result::text)<=20*1024*1024 OR NOT is_admin OR NOT with_foreign; with_foreign:=false; END LOOP;
 IF octet_length(result::text)>20*1024*1024 THEN$a$),
  jsonb_build_array('finance_private.restore_copy_v025(text,bigint,text,text,jsonb)',
   $a$SELECT r.restored_id INTO restored FROM finance_private.restore_receipts_v025 r WHERE r.actor_id=a AND r.fingerprint=fingerprint0;$a$,
   $a$SELECT r.restored_id INTO restored FROM finance_private.restore_receipts_v025 r JOIN finance_private.workspaces w ON w.id=r.restored_id WHERE r.actor_id=a AND r.fingerprint=fingerprint0 AND w.owner_id=a AND w.archived_at IS NULL AND w.revision=r.restored_revision;$a$,
   $a$INSERT INTO finance_private.restore_receipts_v025(actor_id,fingerprint,restored_id) VALUES(a,fingerprint0,restored);$a$,
   $a$INSERT INTO finance_private.restore_receipts_v025(actor_id,fingerprint,restored_id,restored_revision) VALUES(a,fingerprint0,restored,(SELECT w.revision FROM finance_private.workspaces w WHERE w.id=restored)) ON CONFLICT(actor_id,fingerprint) DO UPDATE SET restored_id=excluded.restored_id,restored_revision=excluded.restored_revision,created_at=now();$a$),
  jsonb_build_array('finance_private.valid_state(jsonb)',
   $a$return true;$a$,
   $a$if exists(select 1 from jsonb_array_elements(s->'people') p where jsonb_typeof(p->'id') is distinct from 'string' or jsonb_typeof(p->'name') is distinct from 'string') or exists(select 1 from jsonb_array_elements(s->'accounts') a where jsonb_typeof(a->'id') is distinct from 'string' or jsonb_typeof(a->'name') is distinct from 'string' or jsonb_typeof(a->'owner') is distinct from 'string') then return false; end if;
 if s ? 'categories' and (jsonb_typeof(s->'categories') is distinct from 'object' or exists(select 1 from unnest(array['income','fixed','variable','saving']) k where jsonb_typeof(s->'categories'->k) is distinct from 'array' or jsonb_array_length(s->'categories'->k) not between 1 and 100 or exists(select 1 from jsonb_array_elements(s->'categories'->k) c where jsonb_typeof(c) is distinct from 'string' or length(btrim(c#>>'{}'))=0 or length(c#>>'{}')>100))) then return false; end if;
 if s ? 'planning' and (jsonb_typeof(s->'planning') is distinct from 'object' or exists(select 1 from unnest(array['budgets','goals','rules']) k where jsonb_typeof(s->'planning'->k) is distinct from 'array' or jsonb_array_length(s->'planning'->k)>100)) then return false; end if;
 if s ? 'assets' and (jsonb_typeof(s->'assets') is distinct from 'array' or jsonb_array_length(s->'assets')>100 or exists(select 1 from jsonb_array_elements(s->'assets') x where jsonb_typeof(x) is distinct from 'object')) then return false; end if;
 return true;$a$));
 p jsonb; def text; nxt text; i int; old text; cnt int; bad text; rl text; probe_ok boolean;
 rehearsal boolean:=current_setting('finance.patch_rehearsal',true) IS NOT DISTINCT FROM 'local-copy';
 -- A state shaped like the one the app creates (newState); four copies each break exactly one of the new rules.
 probe jsonb:=$j${"version":1,"people":[{"id":"p1","name":"Anna"}],"accounts":[{"id":"a1","name":"Sajat szamla","owner":"p1","kind":"cash","opening":0},{"id":"a2","name":"Megtakaritas","owner":"p1","kind":"savings","opening":0}],"categories":{"income":["Foallas"],"fixed":["Rezsi"],"variable":["Bevasarlas"],"saving":["Vesztartalek"]},"planning":{"budgets":[],"goals":[],"rules":[]},"assets":[]}$j$;
BEGIN
 IF to_regclass('finance_private.schema_patch_03541') IS NOT NULL THEN RAISE EXCEPTION 'STOP 03541: mar telepitve.'; END IF;
 IF NOT rehearsal THEN
  IF to_regprocedure('public.finance_release_status()') IS NOT NULL THEN EXECUTE 'SELECT public.finance_release_status()' INTO bad; END IF;
  IF bad IS DISTINCT FROM '0.35.22-minor' THEN RAISE EXCEPTION 'STOP 03541: az adatbazis jelzoje nem 0.35.22-minor (%).',coalesce(bad,'nincs'); END IF;
  bad:=NULL;
 END IF;
 IF to_regclass('finance_private.restore_receipts_v025') IS NULL THEN RAISE EXCEPTION 'STOP 03541: hianyzik a restore_receipts_v025 tabla.'; END IF;
 -- The new receipt upsert needs the (actor_id,fingerprint) key (EXPLAIN plans it, nothing runs). The restored rehearsal copy has no constraints, so only the live run checks it.
 IF NOT rehearsal THEN
  BEGIN EXECUTE 'EXPLAIN INSERT INTO finance_private.restore_receipts_v025(actor_id,fingerprint,restored_id) SELECT NULL,NULL,NULL WHERE false ON CONFLICT(actor_id,fingerprint) DO NOTHING';
  EXCEPTION WHEN others THEN RAISE EXCEPTION 'STOP 03541: a restore_receipts_v025 tablan nincs (actor_id,fingerprint) kulcs (%). Semmi nem valtozott.',SQLERRM; END;
 END IF;
 probe_ok:=finance_private.valid_state(probe);
 CREATE TABLE finance_private.schema_patch_03541(name text PRIMARY KEY,definition text NOT NULL,patched_md5 text,applied_at timestamptz NOT NULL DEFAULT now());
 ALTER TABLE finance_private.schema_patch_03541 ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON finance_private.schema_patch_03541 FROM PUBLIC;
 FOR rl IN SELECT r.rolname::text FROM pg_roles r WHERE r.rolname IN ('anonymous','authenticated') LOOP EXECUTE format('REVOKE ALL ON finance_private.schema_patch_03541 FROM %I',rl); END LOOP;
 FOR p IN SELECT x FROM jsonb_array_elements(patches) x LOOP
  IF to_regprocedure(p->>0) IS NULL THEN RAISE EXCEPTION 'STOP 03541: hianyzo fuggveny %',p->>0; END IF;
  def:=pg_get_functiondef(to_regprocedure(p->>0));nxt:=def;
  FOR i IN 1..(jsonb_array_length(p)-1)/2 LOOP
   old:=p->>(2*i-1);cnt:=(length(nxt)-length(replace(nxt,old,'')))/length(old);
   IF cnt<>1 THEN RAISE EXCEPTION 'STOP 03541: az eles % definicioja elter a vartol (%. sor: % talalat). Semmi nem valtozott.',p->>0,i,cnt; END IF;
   nxt:=replace(nxt,old,p->>(2*i));
  END LOOP;
  INSERT INTO finance_private.schema_patch_03541(name,definition) VALUES(p->>0,def);
  EXECUTE nxt;
  -- The rollback refuses to overwrite a function that was changed again after 03541.
  UPDATE finance_private.schema_patch_03541 SET patched_md5=md5(pg_get_functiondef(to_regprocedure(p->>0))) WHERE name=p->>0;
 END LOOP;
 ALTER TABLE finance_private.restore_receipts_v025 ADD COLUMN restored_revision bigint;
 -- The single "return true;" anchor must have put the new checks where they run.
 IF finance_private.valid_state(probe) IS DISTINCT FROM probe_ok OR finance_private.valid_state(jsonb_set(probe,'{people,0,name}','7')) IS NOT FALSE
  OR finance_private.valid_state(jsonb_set(probe,'{categories,income}','[]')) IS NOT FALSE OR finance_private.valid_state(jsonb_set(probe,'{planning}','0')) IS NOT FALSE
  OR finance_private.valid_state(jsonb_set(probe,'{assets}','{}')) IS NOT FALSE THEN RAISE EXCEPTION 'STOP 03541: a valid_state javitas onellenorzese sikertelen. Semmi nem valtozott.'; END IF;
 -- The app refuses every login unless this marker stays 0.35.22-minor; the restored copy has no marker, so only the live run checks it.
 IF NOT rehearsal THEN
  EXECUTE 'SELECT public.finance_release_status()' INTO bad;
  IF bad IS DISTINCT FROM '0.35.22-minor' THEN RAISE EXCEPTION 'STOP 03541: a javitas utan a bejelentkezesi jelzo % lett volna, a belepes leallna. Semmi nem valtozott.',coalesce(bad,'nincs'); END IF;
  bad:=NULL;
 END IF;
 -- Already-unopenable spaces are reported, never changed or blocked from reading.
 SELECT string_agg(w.id::text||' ('||left(w.name,40)||')',', ') INTO bad FROM finance_private.workspaces w WHERE NOT finance_private.valid_state(w.state);
 IF bad IS NOT NULL THEN RAISE NOTICE 'FIGYELEM 03541: mar most is hibas allapotu ter(ek), az alkalmazas ezeket nem nyitja meg: %',bad; END IF;
 RAISE NOTICE 'PASS 03541: 6 szerveroldali javitas alkalmazva.';
END $patch$;
COMMIT;
