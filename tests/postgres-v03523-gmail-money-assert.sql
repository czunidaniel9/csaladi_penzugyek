-- Synthetic local-only integration: real Gmail SQL wrapper + a minimal transactional fixture ledger.
-- This transaction rolls back every fixture change, including the temporary dispatcher definition.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN IF current_user<>'finance_qa_local' OR current_database()<>'postgres' OR NOT EXISTS(SELECT 1 FROM finance_private.qa_access WHERE user_id='11111111-1111-1111-1111-111111111111') THEN RAISE EXCEPTION 'TEST ONLY: synthetic local database required'; END IF; END $$;
CREATE OR REPLACE FUNCTION finance_private.finance_secure_before_gmail_v03513(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u jsonb; w uuid:=(args->>'w')::uuid;
BEGIN
 IF NOT finance_private.mfa_ok(proof) OR finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'fixture MFA/owner' USING ERRCODE='42501'; END IF;
 IF op IS DISTINCT FROM 'save_delta' THEN RAISE EXCEPTION 'Unexpected fixture operation'; END IF;
 FOR u IN SELECT value FROM jsonb_array_elements(args->'upserts') LOOP
  IF jsonb_typeof(u->'amount') IS DISTINCT FROM 'number' OR (u->>'amount')::numeric NOT BETWEEN 0.01 AND 1000000000000 OR (u->>'amount')::numeric<>trunc((u->>'amount')::numeric,2) THEN RAISE EXCEPTION 'fixture invalid amount'; END IF;
  INSERT INTO finance_private.transactions(workspace_id,id,day,payload) VALUES(w,(u->>'id')::uuid,(u->>'date')::date,u-'id'-'date');
 END LOOP;
 RETURN '{"fixture":true}'::jsonb;
END $$;
DO $$
DECLARE a constant uuid:='11111111-1111-1111-1111-111111111111'; w constant uuid:='33333333-3333-3333-3333-333333333333'; first_id constant text:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; second_id constant text:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; d date:=(now() AT TIME ZONE 'Europe/Budapest')::date; doc jsonb; args jsonb; bad jsonb; saved jsonb; n numeric;
BEGIN
 PERFORM set_config('qa.actor',a::text,true);
 doc:=jsonb_build_object('version',1,'transactionId',first_id,'transactionIds',jsonb_build_array(first_id,second_id),'record',jsonb_build_object('sourceKey',repeat('b',64),'status','paid','paidDate',d,'amountExact',1250.57,'amount',NULL));
 args:=jsonb_build_object('w',w,'meta',NULL,'deletes','[]'::jsonb,'gmail_document',doc,'upserts',jsonb_build_array(jsonb_build_object('id',first_id,'type','expense','status','paid','date',d,'from','cash','category','A','amount',750.23),jsonb_build_object('id',second_id,'type','expense','status','paid','date',d,'from','cash','category','B','amount',500.34)));
 FOR bad IN SELECT x FROM (VALUES (jsonb_set(args,'{upserts,0,amount}','750.231'::jsonb)),(jsonb_set(args,'{upserts,0,amount}','750.24'::jsonb)),(jsonb_set(args,'{gmail_document,record,status}','"due"'::jsonb))) AS v(x) LOOP
  BEGIN PERFORM public.finance_secure('save_delta',bad,'fixture-proof'); RAISE EXCEPTION 'Invalid split accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 END LOOP;
 IF EXISTS(SELECT 1 FROM finance_private.transactions WHERE workspace_id=w) OR EXISTS(SELECT 1 FROM finance_private.gmail_documents_v03513 WHERE transaction_id=first_id) THEN RAISE EXCEPTION 'Rejected split wrote rows'; END IF;
 PERFORM public.finance_secure('save_delta',args,'fixture-proof');
 SELECT sum((payload->>'amount')::numeric) INTO n FROM finance_private.transactions WHERE workspace_id=w;
 SELECT document INTO saved FROM finance_private.gmail_documents_v03513 WHERE workspace_id=w AND user_id=a AND transaction_id=first_id;
 IF n IS DISTINCT FROM 1250.57 OR saved IS DISTINCT FROM doc OR (SELECT count(*) FROM finance_private.transactions WHERE workspace_id=w)<>2 THEN RAISE EXCEPTION 'Exact split or archive failed'; END IF;
 BEGIN PERFORM public.finance_secure('save_delta',args,'fixture-proof'); RAISE EXCEPTION 'Duplicate split accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
 IF (SELECT count(*) FROM finance_private.transactions WHERE workspace_id=w)<>2 THEN RAISE EXCEPTION 'Duplicate ledger rows'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS: PostgreSQL exact fractional Gmail split, invalid amounts rejected, archive atomic, duplicate refused' AS qa_result;
