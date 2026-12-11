-- QA ONLY. Requires the actual 0.31-bound schema and an isolated restored database.
-- No additional public callable function; preserve the existing session-bound MFA gate.
BEGIN;
DO $$ BEGIN IF public.finance_release_status()<>'0.31-bound' THEN RAISE EXCEPTION 'Unexpected security release'; END IF; END $$;
CREATE TABLE finance_private.gmail_decisions_v03513(
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 skipped jsonb NOT NULL DEFAULT '{}', deferred jsonb NOT NULL DEFAULT '{}',
 PRIMARY KEY(user_id,workspace_id)
);
CREATE TABLE finance_private.gmail_documents_v03513(
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,
 transaction_id text NOT NULL, document jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,workspace_id,transaction_id),
 CHECK(octet_length(document::text)<=2000000)
);
-- Payment confirmations are append-only and private to their original user and space.
CREATE TABLE finance_private.gmail_payment_events_v03515(
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,
 source_key text NOT NULL CHECK(source_key ~ '^[a-f0-9]{64}$'),
 transaction_id text NOT NULL, event jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,workspace_id,source_key), CHECK(octet_length(event::text)<=10000)
);
CREATE TABLE finance_private.gmail_daily_snapshots_v03515(
 user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,
 backup_day date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), ciphertext bytea NOT NULL,
 PRIMARY KEY(user_id,workspace_id,backup_day)
);
-- Each bounded part is separately encrypted. Retention cascades to its parts.
CREATE TABLE finance_private.gmail_daily_parts_v03516(
 user_id uuid NOT NULL, workspace_id uuid NOT NULL, backup_day date NOT NULL,
 part_no integer NOT NULL CHECK(part_no>0), ciphertext bytea NOT NULL,
 PRIMARY KEY(user_id,workspace_id,backup_day,part_no),
 FOREIGN KEY(user_id,workspace_id,backup_day) REFERENCES finance_private.gmail_daily_snapshots_v03515(user_id,workspace_id,backup_day) ON DELETE CASCADE
);
ALTER TABLE finance_private.gmail_daily_parts_v03516 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.gmail_daily_parts_v03516 FROM PUBLIC,anonymous,authenticated;
ALTER TABLE finance_private.gmail_payment_events_v03515 ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_private.gmail_daily_snapshots_v03515 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.gmail_payment_events_v03515,finance_private.gmail_daily_snapshots_v03515 FROM PUBLIC,anonymous,authenticated;
ALTER TABLE finance_private.gmail_decisions_v03513 ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_private.gmail_documents_v03513 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.gmail_decisions_v03513,finance_private.gmail_documents_v03513 FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.gmail_scope_v03513(w uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor();
BEGIN
 IF a IS NULL OR w IS NULL OR coalesce(finance_private.access_role(w),'') NOT IN ('owner','editor') THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM finance_private.workspaces WHERE id=w AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND OR coalesce(finance_private.access_role(w),'') NOT IN ('owner','editor') THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 RETURN a;
END $$;
CREATE FUNCTION finance_private.gmail_map_ok_v03513(m jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR octet_length(m::text)>1000000 THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM jsonb_each(m) j WHERE j.key !~ '^[a-f0-9]{64}$' OR jsonb_typeof(j.value)<>'number' OR j.value::text !~ '^[1-9][0-9]{0,15}$' OR length(j.value::text)>16 OR (j.value::text)::numeric>9007199254740991);
END $$;
-- Only the MFA-bound dispatcher calls these helpers, after acquiring the workspace lock.
CREATE FUNCTION finance_private.gmail_snapshot_v03515(w uuid,a uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  -- All writes use the same workspace lock. A single statement reads one consistent snapshot.
  -- Reject oversized exports before building the full JSON response.
  IF coalesce((SELECT sum(octet_length(document::text)::bigint+200) FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w),0)>17000000 THEN RAISE EXCEPTION 'A Gmail-archívum túl nagy az egyfájlos mentéshez'; END IF;
  IF coalesce((SELECT sum(octet_length(event::text)::bigint+200) FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w),0)>2000000 THEN RAISE EXCEPTION 'A fizetési archívum túl nagy az egyfájlos mentéshez'; END IF;
  SELECT jsonb_build_object('format','finance-gmail-archive','version',1,'userId',a,'workspaceId',w,'createdAt',now(),
   'decisions',coalesce((SELECT jsonb_build_object('revision',revision,'skipped',skipped,'deferred',deferred) FROM finance_private.gmail_decisions_v03513 WHERE user_id=a AND workspace_id=w),' {"revision":0,"skipped":{},"deferred":{}}'::jsonb),
   'documents',coalesce((SELECT jsonb_agg(jsonb_build_object('id',transaction_id,'createdAt',created_at,'document',document) ORDER BY transaction_id) FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w),'[]'::jsonb),
   'paymentEvents',coalesce((SELECT jsonb_agg(jsonb_build_object('sourceKey',source_key,'id',transaction_id,'createdAt',created_at,'event',event) ORDER BY source_key) FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w),'[]'::jsonb)) INTO result;
  IF octet_length(result::text)>20000000 THEN RAISE EXCEPTION 'A Gmail-archívum túl nagy az egyfájlos mentéshez'; END IF;
  RETURN result;
END $$;
CREATE FUNCTION finance_private.gmail_daily_prune_v03516(w uuid,a uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 DELETE FROM finance_private.gmail_daily_snapshots_v03515 s WHERE s.user_id=a AND s.workspace_id=w AND s.backup_day NOT IN(SELECT z.backup_day FROM finance_private.gmail_daily_snapshots_v03515 z WHERE z.user_id=a AND z.workspace_id=w ORDER BY z.backup_day DESC LIMIT 3);
END $$;
CREATE FUNCTION finance_private.gmail_daily_before_v03515(w uuid,a uuid,keep_day date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE day0 date:=(now() AT TIME ZONE 'Europe/Budapest')::date; master text; raw bytea; header jsonb; part jsonb; seq integer:=0; nd bigint; ne bigint;
BEGIN
 IF EXISTS(SELECT 1 FROM finance_private.gmail_daily_snapshots_v03515 WHERE user_id=a AND workspace_id=w AND backup_day=day0) THEN RETURN; END IF;
 SELECT encryption_key INTO STRICT master FROM finance_private.backup_master WHERE singleton;
 SELECT count(*) INTO nd FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w;
 SELECT count(*) INTO ne FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w;
 header:=jsonb_build_object('format','finance-gmail-archive','version',2,'userId',a,'workspaceId',w,'day',to_char(day0,'YYYY-MM-DD'),'createdAt',now(),'documentsCount',nd,'eventsCount',ne,
 'decisions',coalesce((SELECT jsonb_build_object('revision',revision,'skipped',skipped,'deferred',deferred) FROM finance_private.gmail_decisions_v03513 WHERE user_id=a AND workspace_id=w),' {"revision":0,"skipped":{},"deferred":{}}'::jsonb));
 raw:=convert_to(header::text,'UTF8');
 INSERT INTO finance_private.gmail_daily_snapshots_v03515(user_id,workspace_id,backup_day,ciphertext) VALUES(a,w,day0,finance_private.pgp_sym_encrypt_bytea(raw,master,'cipher-algo=aes256,compress-algo=1'));
 -- Ordered byte-based groups, each <= 4 MB + one bounded row plus small envelope.
 -- No whole-archive aggregation and no full-export cap on the mutation path.
 FOR part IN WITH rows0 AS (
  SELECT 'd:'||transaction_id AS k,jsonb_build_object('kind','document','id',transaction_id,'createdAt',created_at,'document',document) AS row0 FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w
  UNION ALL SELECT 'e:'||source_key,jsonb_build_object('kind','event','sourceKey',source_key,'id',transaction_id,'createdAt',created_at,'event',event) FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w
 ), grouped AS (
  SELECT k,row0,(sum(octet_length(row0::text)::bigint+4) OVER(ORDER BY k ROWS UNBOUNDED PRECEDING)-1)/4000000 AS grp FROM rows0
 ) SELECT jsonb_agg(row0 ORDER BY k) FROM grouped GROUP BY grp ORDER BY grp LOOP
  seq:=seq+1;
  raw:=convert_to(jsonb_build_object('version',2,'userId',a,'workspaceId',w,'day',to_char(day0,'YYYY-MM-DD'),'part',seq,'rows',part)::text,'UTF8');
  IF octet_length(raw)>6100000 THEN RAISE EXCEPTION 'A Gmail-mentés egy része túl nagy'; END IF;
  INSERT INTO finance_private.gmail_daily_parts_v03516 VALUES(a,w,day0,seq,finance_private.pgp_sym_encrypt_bytea(raw,master,'cipher-algo=aes256,compress-algo=1'));
 END LOOP;
 -- Authenticate the expected part count in the encrypted header, not just SQL metadata.
 raw:=convert_to((header||jsonb_build_object('parts',seq))::text,'UTF8');
 UPDATE finance_private.gmail_daily_snapshots_v03515 SET ciphertext=finance_private.pgp_sym_encrypt_bytea(raw,master,'cipher-algo=aes256,compress-algo=1') WHERE user_id=a AND workspace_id=w AND backup_day=day0;
 DELETE FROM finance_private.gmail_daily_snapshots_v03515 s WHERE s.user_id=a AND s.workspace_id=w AND s.backup_day IS DISTINCT FROM keep_day AND s.backup_day NOT IN(SELECT z.backup_day FROM finance_private.gmail_daily_snapshots_v03515 z WHERE z.user_id=a AND z.workspace_id=w ORDER BY z.backup_day DESC LIMIT 3);
END $$;
CREATE FUNCTION finance_private.gmail_daily_header_v03516(w uuid,a uuid,day0 date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE master text; sealed bytea; v jsonb;
BEGIN
 SELECT ciphertext INTO STRICT sealed FROM finance_private.gmail_daily_snapshots_v03515 WHERE user_id=a AND workspace_id=w AND backup_day=day0;
 SELECT encryption_key INTO STRICT master FROM finance_private.backup_master WHERE singleton;
 v:=convert_from(finance_private.pgp_sym_decrypt_bytea(sealed,master),'UTF8')::jsonb;
 IF v->>'userId' IS DISTINCT FROM a::text OR v->>'workspaceId' IS DISTINCT FROM w::text OR v->>'format' IS DISTINCT FROM 'finance-gmail-archive' OR coalesce(v->>'version','') NOT IN ('1','2') OR (v->>'version'='2' AND v->>'day' IS DISTINCT FROM to_char(day0,'YYYY-MM-DD')) THEN RAISE EXCEPTION 'Sérült vagy másik térhez tartozó mentés'; END IF;
 RETURN v;
END $$;
CREATE FUNCTION finance_private.gmail_daily_rows_v03516(w uuid,a uuid,day0 date) RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h jsonb; p record; v jsonb; master text; seq integer:=0; nd bigint:=0; ne bigint:=0; r jsonb;
BEGIN
 h:=finance_private.gmail_daily_header_v03516(w,a,day0);
 IF h->>'version'='1' THEN
  RETURN QUERY SELECT x||jsonb_build_object('kind','document') FROM jsonb_array_elements(h->'documents') x;
  RETURN QUERY SELECT x||jsonb_build_object('kind','event') FROM jsonb_array_elements(coalesce(h->'paymentEvents','[]'::jsonb)) x;
  RETURN;
 END IF;
 SELECT encryption_key INTO STRICT master FROM finance_private.backup_master WHERE singleton;
 FOR p IN SELECT part_no,ciphertext FROM finance_private.gmail_daily_parts_v03516 WHERE user_id=a AND workspace_id=w AND backup_day=day0 ORDER BY part_no LOOP
  seq:=seq+1; v:=convert_from(finance_private.pgp_sym_decrypt_bytea(p.ciphertext,master),'UTF8')::jsonb;
  IF p.part_no<>seq OR v->>'version' IS DISTINCT FROM '2' OR v->>'userId' IS DISTINCT FROM a::text OR v->>'workspaceId' IS DISTINCT FROM w::text OR v->>'day' IS DISTINCT FROM to_char(day0,'YYYY-MM-DD') OR v->>'part' IS DISTINCT FROM seq::text OR jsonb_typeof(v->'rows') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Sérült Gmail-mentési rész'; END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(v->'rows') x LOOP
   IF r->>'kind'='document' THEN nd:=nd+1; ELSIF r->>'kind'='event' THEN ne:=ne+1; ELSE RAISE EXCEPTION 'Ismeretlen Gmail-mentési rekord'; END IF;
   RETURN NEXT r;
  END LOOP;
 END LOOP;
 IF seq IS DISTINCT FROM (h->>'parts')::integer OR nd IS DISTINCT FROM (h->>'documentsCount')::bigint OR ne IS DISTINCT FROM (h->>'eventsCount')::bigint THEN RAISE EXCEPTION 'Hiányos Gmail-mentés'; END IF;
END $$;
CREATE FUNCTION finance_private.gmail_daily_read_v03515(w uuid,a uuid,day0 date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE h jsonb; result jsonb; size0 bigint;
BEGIN
 h:=finance_private.gmail_daily_header_v03516(w,a,day0);
 IF h->>'version'='1' THEN RETURN h; END IF;
 -- The existing single-file browser export remains bounded. A large snapshot can still be restored without aggregating a JSON file.
 SELECT coalesce(sum(octet_length(r::text)::bigint+4),0) INTO size0 FROM finance_private.gmail_daily_rows_v03516(w,a,day0) r;
 IF size0+octet_length(h::text)>19000000 THEN RAISE EXCEPTION 'A napi Gmail-mentés több részből áll; egyfájlos letöltéshez túl nagy'; END IF;
 SELECT (h-'parts'-'documentsCount'-'eventsCount'-'day')||jsonb_build_object('version',1,'documents',coalesce(jsonb_agg(r-'kind' ORDER BY r->>'id') FILTER(WHERE r->>'kind'='document'),'[]'::jsonb),'paymentEvents',coalesce(jsonb_agg(r-'kind' ORDER BY r->>'sourceKey') FILTER(WHERE r->>'kind'='event'),'[]'::jsonb)) INTO result FROM finance_private.gmail_daily_rows_v03516(w,a,day0) r;
 IF octet_length(result::text)>20000000 THEN RAISE EXCEPTION 'A Gmail-archívum túl nagy az egyfájlos mentéshez'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION finance_private.gmail_snapshot_v03515(uuid,uuid),finance_private.gmail_daily_before_v03515(uuid,uuid,date),finance_private.gmail_daily_read_v03515(uuid,uuid,date),finance_private.gmail_daily_header_v03516(uuid,uuid,date),finance_private.gmail_daily_rows_v03516(uuid,uuid,date),finance_private.gmail_daily_prune_v03516(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
-- Keep the existing dispatcher implementation intact, including all older operations.
ALTER FUNCTION public.finance_secure(text,jsonb,text) SET SCHEMA finance_private;
ALTER FUNCTION finance_private.finance_secure(text,jsonb,text) RENAME TO finance_secure_before_gmail_v03513;
CREATE FUNCTION public.finance_secure(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid; w uuid; n bigint; doc jsonb; tid text; result jsonb; ev jsonb; rec jsonb; oldrow jsonb; newrow jsonb; paid_day date; inv text; expected_id text; snap jsonb; docs_missing bigint; docs_conflict bigint; ev_missing bigint; ev_conflict bigint; drow bigint; erow bigint;
BEGIN
 IF NOT finance_private.mfa_ok(proof) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(args) IS DISTINCT FROM 'object' OR octet_length(args::text)>21000000 THEN RAISE EXCEPTION 'Érvénytelen kérés'; END IF;
 IF op NOT IN ('gmail_store_get','gmail_store_save','gmail_documents_list','gmail_document_get','gmail_backup_get','gmail_backup_daily_list','gmail_backup_daily_get','gmail_backup_restore_preview','gmail_backup_restore_missing') AND NOT (op='save_delta' AND (args ? 'gmail_document' OR args ? 'gmail_payment_event')) THEN
  RETURN finance_private.finance_secure_before_gmail_v03513(op,args,proof);
 END IF;
 w:=(args->>'w')::uuid; a:=finance_private.gmail_scope_v03513(w);
 IF op='gmail_store_get' THEN
  RETURN coalesce((SELECT jsonb_build_object('revision',revision,'skipped',skipped,'deferred',deferred) FROM finance_private.gmail_decisions_v03513 WHERE user_id=a AND workspace_id=w),' {"revision":0,"skipped":{},"deferred":{}}'::jsonb);
 ELSIF op='gmail_store_save' THEN
  IF NOT finance_private.gmail_map_ok_v03513(args->'skipped') OR NOT finance_private.gmail_map_ok_v03513(args->'deferred') OR args->>'revision' IS NULL THEN RAISE EXCEPTION 'Érvénytelen Gmail-döntések'; END IF;
  PERFORM finance_private.gmail_daily_before_v03515(w,a);
  INSERT INTO finance_private.gmail_decisions_v03513(user_id,workspace_id) VALUES(a,w) ON CONFLICT DO NOTHING;
  UPDATE finance_private.gmail_decisions_v03513 SET skipped=args->'skipped',deferred=args->'deferred',revision=revision+1 WHERE user_id=a AND workspace_id=w AND revision=(args->>'revision')::bigint RETURNING revision INTO n;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gmail-döntés ütközés; frissíts' USING ERRCODE='40001'; END IF;
  RETURN jsonb_build_object('revision',n,'skipped',args->'skipped','deferred',args->'deferred');
 ELSIF op='gmail_backup_get' THEN
  RETURN finance_private.gmail_snapshot_v03515(w,a);
 ELSIF op='gmail_backup_daily_list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('day',backup_day,'at',created_at) ORDER BY backup_day DESC) FROM finance_private.gmail_daily_snapshots_v03515 WHERE user_id=a AND workspace_id=w),'[]'::jsonb);
 ELSIF op='gmail_backup_daily_get' THEN
  RETURN finance_private.gmail_daily_read_v03515(w,a,(args->>'day')::date);
 ELSIF op IN ('gmail_backup_restore_preview','gmail_backup_restore_missing') THEN
  -- Same user, same workspace; only restore absent archival rows. No ledger writes,
  -- no decision rollback, no overwriting newer archive records. The expected plan
  -- is compared again under the workspace lock before any writes.
  paid_day:=(args->>'day')::date;
  PERFORM finance_private.gmail_daily_header_v03516(w,a,paid_day);
  SELECT count(*) FILTER(WHERE d.transaction_id IS NULL),count(*) FILTER(WHERE d.transaction_id IS NOT NULL AND d.document IS DISTINCT FROM j->'document') INTO docs_missing,docs_conflict
  FROM (SELECT r AS j FROM finance_private.gmail_daily_rows_v03516(w,a,paid_day) r WHERE r->>'kind'='document') q LEFT JOIN finance_private.gmail_documents_v03513 d ON d.user_id=a AND d.workspace_id=w AND d.transaction_id=j->>'id';
  SELECT count(*) FILTER(WHERE e.source_key IS NULL),count(*) FILTER(WHERE e.source_key IS NOT NULL AND (e.event IS DISTINCT FROM j->'event' OR e.transaction_id IS DISTINCT FROM j->>'id')) INTO ev_missing,ev_conflict
  FROM (SELECT r AS j FROM finance_private.gmail_daily_rows_v03516(w,a,paid_day) r WHERE r->>'kind'='event') q LEFT JOIN finance_private.gmail_payment_events_v03515 e ON e.user_id=a AND e.workspace_id=w AND e.source_key=j->>'sourceKey';
  result:=jsonb_build_object('day',paid_day,'documentsMissing',docs_missing,'documentsConflict',docs_conflict,'paymentEventsMissing',ev_missing,'paymentEventsConflict',ev_conflict,'decisionsUnchanged',true,'ledgerUnchanged',true);
  IF op='gmail_backup_restore_preview' THEN RETURN result; END IF;
  IF args->'expected' IS DISTINCT FROM result OR docs_conflict<>0 OR ev_conflict<>0 THEN RAISE EXCEPTION 'A visszaállítási terv megváltozott vagy ütközést tartalmaz' USING ERRCODE='40001'; END IF;
  IF docs_missing+ev_missing=0 THEN RETURN result||jsonb_build_object('restored',false); END IF;
  -- Preserve the source snapshot even when it is the oldest retained day.
  PERFORM finance_private.gmail_daily_before_v03515(w,a,paid_day);
  INSERT INTO finance_private.gmail_documents_v03513(user_id,workspace_id,transaction_id,document,created_at)
   SELECT a,w,j->>'id',j->'document',(j->>'createdAt')::timestamptz FROM (SELECT r AS j FROM finance_private.gmail_daily_rows_v03516(w,a,paid_day) r WHERE r->>'kind'='document') q WHERE NOT EXISTS(SELECT 1 FROM finance_private.gmail_documents_v03513 d WHERE d.user_id=a AND d.workspace_id=w AND d.transaction_id=j->>'id');
  GET DIAGNOSTICS drow=ROW_COUNT;
  INSERT INTO finance_private.gmail_payment_events_v03515(user_id,workspace_id,source_key,transaction_id,event,created_at)
   SELECT a,w,j->>'sourceKey',j->>'id',j->'event',(j->>'createdAt')::timestamptz FROM (SELECT r AS j FROM finance_private.gmail_daily_rows_v03516(w,a,paid_day) r WHERE r->>'kind'='event') q WHERE NOT EXISTS(SELECT 1 FROM finance_private.gmail_payment_events_v03515 e WHERE e.user_id=a AND e.workspace_id=w AND e.source_key=j->>'sourceKey');
  GET DIAGNOSTICS erow=ROW_COUNT;
  IF drow<>docs_missing OR erow<>ev_missing THEN RAISE EXCEPTION 'Visszaállítási eltérés; nincs mentés'; END IF;
  PERFORM finance_private.gmail_daily_prune_v03516(w,a);
  RETURN result||jsonb_build_object('restored',true);
 ELSIF op='gmail_documents_list' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',transaction_id,'at',created_at,'title',left(document->'record'->>'title',200)) ORDER BY transaction_id) FROM (SELECT * FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w AND (args->>'before' IS NULL OR transaction_id>(args->>'before')) ORDER BY transaction_id LIMIT 100) q),'[]'::jsonb);
 ELSIF op='gmail_document_get' THEN
  RETURN (SELECT document FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w AND transaction_id=args->>'id');
 END IF;
 -- Validate the confirmation against the current locked ledger row, not just client claims.
 IF args ? 'gmail_payment_event' THEN
  IF args ? 'gmail_document' THEN RAISE EXCEPTION 'Két külön Gmail-művelet egy kérésben'; END IF;
  ev:=args->'gmail_payment_event'; rec:=ev->'record'; tid:=ev->>'transactionId'; inv:=rec->>'invoiceKey';
  IF jsonb_typeof(ev) IS DISTINCT FROM 'object' OR ev->>'version' IS DISTINCT FROM '1' OR octet_length(ev::text)>10000 OR jsonb_typeof(rec) IS DISTINCT FROM 'object' OR coalesce(ev->>'sourceKey','') !~ '^[a-f0-9]{64}$' OR ev->>'sourceKey' IS DISTINCT FROM rec->>'sourceKey' OR coalesce(inv,'') !~ '^[a-f0-9]{64}$' OR rec->>'status' IS DISTINCT FROM 'paid' OR coalesce(rec->>'paidDate','') !~ '^\d{4}-\d{2}-\d{2}$' OR jsonb_typeof(rec->'amountExact') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Érvénytelen fizetési esemény'; END IF;
  expected_id:=substr(inv,1,8)||'-'||substr(inv,9,4)||'-4'||substr(inv,14,3)||'-8'||substr(inv,18,3)||'-'||substr(inv,21,12);
  paid_day:=(rec->>'paidDate')::date;
  IF tid IS DISTINCT FROM expected_id OR paid_day>(now() AT TIME ZONE 'Europe/Budapest')::date OR to_char(paid_day,'YYYY-MM-DD') IS DISTINCT FROM rec->>'paidDate' THEN RAISE EXCEPTION 'Érvénytelen fizetési azonosító vagy dátum'; END IF;
  IF jsonb_typeof(args->'upserts') IS DISTINCT FROM 'array' OR jsonb_array_length(args->'upserts')<>1 OR args->'deletes' IS DISTINCT FROM '[]'::jsonb OR nullif(args->'meta','null'::jsonb) IS NOT NULL THEN RAISE EXCEPTION 'A fizetési esemény külön mentendő'; END IF;
  SELECT t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')) INTO oldrow FROM finance_private.transactions t WHERE t.workspace_id=w AND t.id::text=tid;
  newrow:=args->'upserts'->0;
  IF oldrow IS NULL OR oldrow->>'type' IS DISTINCT FROM 'expense' OR oldrow->>'status' IS DISTINCT FROM 'planned' OR oldrow->'amount' IS DISTINCT FROM rec->'amountExact' OR newrow IS DISTINCT FROM (oldrow||jsonb_build_object('status','paid','date',rec->>'paidDate')) THEN RAISE EXCEPTION 'A korábbi tétel megváltozott; ellenőrizd újra' USING ERRCODE='40001'; END IF;
  PERFORM finance_private.gmail_daily_before_v03515(w,a);
  result:=finance_private.finance_secure_before_gmail_v03513(op,args-'gmail_payment_event',proof);
  INSERT INTO finance_private.gmail_payment_events_v03515(user_id,workspace_id,source_key,transaction_id,event) VALUES(a,w,ev->>'sourceKey',tid,ev);
  RETURN result;
 END IF;
 -- Same transaction as the existing revision-checked ledger write; failures roll back both.
 doc:=args->'gmail_document'; tid:=doc->>'transactionId';
 IF jsonb_typeof(doc) IS DISTINCT FROM 'object' OR doc->>'version' IS DISTINCT FROM '1' OR octet_length(doc::text)>2000000 OR jsonb_typeof(doc->'record') IS DISTINCT FROM 'object' OR coalesce(doc->'record'->>'sourceKey','') !~ '^[a-f0-9]{64}$' OR coalesce(tid,'') !~ '^[a-f0-9-]{36}$' OR jsonb_typeof(args->'upserts') IS DISTINCT FROM 'array' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(args->'upserts') t WHERE t->>'id'=tid) THEN RAISE EXCEPTION 'Érvénytelen számlaadat'; END IF;
 IF doc ? 'transactionIds' THEN
  IF jsonb_typeof(doc->'transactionIds') IS DISTINCT FROM 'array' OR jsonb_array_length(doc->'transactionIds') NOT BETWEEN 2 AND 100 OR doc->'transactionIds'->>0 IS DISTINCT FROM tid OR jsonb_array_length(doc->'transactionIds')<>jsonb_array_length(args->'upserts') OR args->'deletes' IS DISTINCT FROM '[]'::jsonb OR nullif(args->'meta','null'::jsonb) IS NOT NULL THEN RAISE EXCEPTION 'Érvénytelen kategóriabontás'; END IF;
  IF (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(doc->'transactionIds') x)<>jsonb_array_length(doc->'transactionIds') OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(doc->'transactionIds') x WHERE x !~ '^[a-f0-9-]{36}$' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(args->'upserts') u WHERE u->>'id'=x) OR EXISTS(SELECT 1 FROM finance_private.transactions t WHERE t.workspace_id=w AND t.id::text=x)) THEN RAISE EXCEPTION 'Ütköző vagy hiányzó kategóriabontási azonosító'; END IF;
  rec:=doc->'record';
  IF rec->>'status' IS DISTINCT FROM 'paid' OR coalesce(rec->>'partialPayment','false')<>'false' OR jsonb_typeof(coalesce(nullif(rec->'amountExact','null'::jsonb),rec->'amount')) IS DISTINCT FROM 'number' OR EXISTS(SELECT 1 FROM jsonb_array_elements(args->'upserts') u WHERE u->>'type' IS DISTINCT FROM 'expense' OR u->>'status' IS DISTINCT FROM 'paid' OR u->>'date' IS DISTINCT FROM rec->>'paidDate' OR u->>'from' IS DISTINCT FROM args->'upserts'->0->>'from' OR jsonb_typeof(u->'amount') IS DISTINCT FROM 'number' OR (u->>'amount')::numeric<=0 OR (u->>'amount')::numeric>1000000000000 OR (u->>'amount')::numeric<>trunc((u->>'amount')::numeric,2)) OR (SELECT sum((u->>'amount')::numeric) FROM jsonb_array_elements(args->'upserts') u) IS DISTINCT FROM (coalesce(nullif(rec->'amountExact','null'::jsonb),rec->'amount'))::numeric THEN RAISE EXCEPTION 'A bontás összege vagy fizetési állapota eltér'; END IF;
 END IF;
 PERFORM finance_private.gmail_daily_before_v03515(w,a);
 result:=finance_private.finance_secure_before_gmail_v03513(op,args-'gmail_document',proof);
 INSERT INTO finance_private.gmail_documents_v03513(user_id,workspace_id,transaction_id,document) VALUES(a,w,tid,doc);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION finance_private.gmail_scope_v03513(uuid),finance_private.gmail_map_ok_v03513(jsonb),finance_private.finance_secure_before_gmail_v03513(text,jsonb,text),public.finance_secure(text,jsonb,text) FROM PUBLIC,anonymous,authenticated;
DO $$ BEGIN IF public.finance_release_status()<>'0.31-bound' THEN RAISE EXCEPTION 'Security cutover failed'; END IF; END $$;
COMMIT;
