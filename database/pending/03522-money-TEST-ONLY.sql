-- Local-only rehearsal. The actual live schema is NOT modified by this package.
\set ON_ERROR_STOP on
BEGIN;
DO $guard$ DECLARE st text; tx text; nextst text; nexttx text; BEGIN
 IF current_database()<>'finance_money_qa' OR current_user<>'finance_qa_local' OR current_setting('finance.qa_only',true) IS DISTINCT FROM 'synthetic' THEN RAISE EXCEPTION 'TEST ONLY: isolated local database required'; END IF;
 st:=pg_get_functiondef('finance_private.valid_state(jsonb)'::regprocedure);tx:=pg_get_functiondef('finance_private.valid_transaction(jsonb,jsonb)'::regprocedure);
 IF position($old$'^-?[0-9]{1,13}$'$old$ in st)=0 OR position($old$'^[0-9]{1,13}$'$old$ in tx)=0 OR position('not between 1 and 1000000000000' in tx)=0 THEN RAISE EXCEPTION 'Unexpected original validators'; END IF;
 -- Preserve the complete original definitions, language, security settings and ACLs.
 CREATE TABLE finance_private.qa_money_original(name text PRIMARY KEY,definition text NOT NULL);
 INSERT INTO finance_private.qa_money_original VALUES('state',st),('transaction',tx);
 REVOKE ALL ON finance_private.qa_money_original FROM PUBLIC;
 nextst:=replace(st,$old$'^-?[0-9]{1,13}$'$old$,$new$'^-?[0-9]{1,13}([.][0-9]{1,2})?$'$new$);
 nexttx:=replace(replace(tx,$old$'^[0-9]{1,13}$'$old$,$new$'^[0-9]{1,13}([.][0-9]{1,2})?$'$new$),'not between 1 and 1000000000000','not between 0.01 and 1000000000000');
 EXECUTE nextst;EXECUTE nexttx;
 IF EXISTS(SELECT 1 FROM finance_private.workspaces w WHERE NOT finance_private.valid_state(w.state)) OR EXISTS(SELECT 1 FROM finance_private.transactions t JOIN finance_private.workspaces w ON w.id=t.workspace_id WHERE NOT finance_private.valid_transaction(t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')),w.state)) THEN RAISE EXCEPTION 'Existing synthetic rows did not validate'; END IF;
END $guard$;
COMMIT;
