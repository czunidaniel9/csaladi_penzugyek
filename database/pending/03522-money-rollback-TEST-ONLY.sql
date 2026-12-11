\set ON_ERROR_STOP on
BEGIN;
DO $rollback$ DECLARE st text; tx text; BEGIN
 IF current_database()<>'finance_money_qa' OR current_user<>'finance_qa_local' OR current_setting('finance.qa_only',true) IS DISTINCT FROM 'synthetic' THEN RAISE EXCEPTION 'TEST ONLY: isolated local database required'; END IF;
 SELECT definition INTO STRICT st FROM finance_private.qa_money_original WHERE name='state';SELECT definition INTO STRICT tx FROM finance_private.qa_money_original WHERE name='transaction';
 -- Restoring the old validators is transactional; any fractional data prevents rollback.
 EXECUTE st;EXECUTE tx;
 IF EXISTS(SELECT 1 FROM finance_private.workspaces w WHERE NOT finance_private.valid_state(w.state)) OR EXISTS(SELECT 1 FROM finance_private.transactions t JOIN finance_private.workspaces w ON w.id=t.workspace_id WHERE NOT finance_private.valid_transaction(t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')),w.state)) THEN RAISE EXCEPTION 'Lossless rollback blocked: incompatible rows'; END IF;
 DROP TABLE finance_private.qa_money_original;
END $rollback$;
COMMIT;
