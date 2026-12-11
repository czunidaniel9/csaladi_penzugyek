\set ON_ERROR_STOP on
-- Real PostgreSQL, synthetic fixture, no real financial data.
DO $$ DECLARE a constant uuid:='11111111-1111-1111-1111-111111111111'; b constant uuid:='22222222-2222-2222-2222-222222222222'; w constant uuid:='33333333-3333-3333-3333-333333333333'; other constant uuid:='44444444-4444-4444-4444-444444444444'; d date:=(now() AT TIME ZONE 'Europe/Budapest')::date; h jsonb; p jsonb; q jsonb; n bigint; part0 bytea;
BEGIN
 PERFORM set_config('qa.actor',a::text,true);
 -- >20 MB archive: 20 x 1.1 MB plus one small event. The old full export must reject it.
 INSERT INTO finance_private.gmail_documents_v03513(user_id,workspace_id,transaction_id,document) SELECT a,w,'doc-'||lpad(i::text,3,'0'),jsonb_build_object('version',1,'record',jsonb_build_object('payload',repeat('x',1100000))) FROM generate_series(1,20) i;
 INSERT INTO finance_private.gmail_payment_events_v03515(user_id,workspace_id,source_key,transaction_id,event) VALUES(a,w,repeat('a',64),'doc-001','{"version":1,"sample":"synthetic"}');
 BEGIN PERFORM finance_private.gmail_snapshot_v03515(w,a); RAISE EXCEPTION 'unexpected oversized full export' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 -- Daily snapshot creation must no longer fail at the full-export limit.
 PERFORM finance_private.gmail_daily_before_v03515(w,a);
 h:=finance_private.gmail_daily_header_v03516(w,a,d);
 IF h->>'version'<>'2' OR (h->>'parts')::int<2 OR (h->>'documentsCount')::int<>20 OR (h->>'eventsCount')::int<>1 THEN RAISE EXCEPTION 'manifest mismatch'; END IF;
 SELECT count(*) INTO n FROM finance_private.gmail_daily_rows_v03516(w,a,d); IF n<>21 THEN RAISE EXCEPTION 'row count mismatch'; END IF;
 -- A decision mutation still succeeds after the snapshot is large.
 q:=public.finance_secure('gmail_store_save',jsonb_build_object('w',w,'revision',0,'skipped','{}'::jsonb,'deferred','{}'::jsonb),'fixture-proof'); IF q->>'revision'<>'1' THEN RAISE EXCEPTION 'decision write failed'; END IF;
 -- Delete only synthetic fixture rows to exercise append-only restoration.
 DELETE FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w AND transaction_id='doc-001';
 DELETE FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w;
 p:=public.finance_secure('gmail_backup_restore_preview',jsonb_build_object('w',w,'day',d),'fixture-proof'); IF p->>'documentsMissing'<>'1' OR p->>'paymentEventsMissing'<>'1' OR p->>'documentsConflict'<>'0' THEN RAISE EXCEPTION 'restore preview mismatch'; END IF;
 q:=public.finance_secure('gmail_backup_restore_missing',jsonb_build_object('w',w,'day',d,'expected',p),'fixture-proof'); IF q->>'restored'<>'true' THEN RAISE EXCEPTION 'restore failed'; END IF;
 IF (SELECT count(*) FROM finance_private.gmail_documents_v03513 WHERE user_id=a AND workspace_id=w)<>20 OR (SELECT count(*) FROM finance_private.gmail_payment_events_v03515 WHERE user_id=a AND workspace_id=w)<>1 THEN RAISE EXCEPTION 'restored rows mismatch'; END IF;
 -- Old previews cannot be reused, and no existing rows may be overwritten.
 BEGIN PERFORM public.finance_secure('gmail_backup_restore_missing',jsonb_build_object('w',w,'day',d,'expected',p),'fixture-proof'); RAISE EXCEPTION 'stale preview accepted' USING ERRCODE='XX000'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 -- Wrong user cannot see another member's backups despite access to the same workspace.
 PERFORM set_config('qa.actor',b::text,true); q:=public.finance_secure('gmail_backup_daily_list',jsonb_build_object('w',w),'fixture-proof'); IF q IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'cross-user leak'; END IF;
 BEGIN PERFORM public.finance_secure('gmail_backup_daily_list',jsonb_build_object('w',other),'fixture-proof'); RAISE EXCEPTION 'unauthorized space accepted' USING ERRCODE='XX000'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('qa.actor',a::text,true); BEGIN PERFORM public.finance_secure('gmail_backup_daily_list',jsonb_build_object('w',w),'bad-proof'); RAISE EXCEPTION 'MFA bypass' USING ERRCODE='XX000'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Corrupt/missing encrypted part must never yield a partial restore or successful export.
 SELECT ciphertext INTO part0 FROM finance_private.gmail_daily_parts_v03516 WHERE user_id=a AND workspace_id=w AND backup_day=d AND part_no=1;
 DELETE FROM finance_private.gmail_daily_parts_v03516 WHERE user_id=a AND workspace_id=w AND backup_day=d AND part_no=1;
 BEGIN PERFORM count(*) FROM finance_private.gmail_daily_rows_v03516(w,a,d); RAISE EXCEPTION 'missing part accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 INSERT INTO finance_private.gmail_daily_parts_v03516 VALUES(a,w,d,1,part0);
 IF has_table_privilege('authenticated','finance_private.gmail_daily_parts_v03516','SELECT') OR has_function_privilege('authenticated','finance_private.gmail_daily_rows_v03516(uuid,uuid,date)','EXECUTE') OR has_function_privilege('anonymous','public.finance_secure(text,jsonb,text)','EXECUTE') THEN RAISE EXCEPTION 'direct access granted'; END IF;
END $$;
SELECT 'PASS: large segmented backup, restore, stale preview, user/workspace isolation, missing part, grants' AS qa_result;
