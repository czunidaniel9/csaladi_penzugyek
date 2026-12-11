\set ON_ERROR_STOP on
DO $test$ DECLARE s jsonb; t jsonb; n numeric; BEGIN
 SELECT state INTO s FROM finance_private.workspaces WHERE id='w';
 SELECT payload||jsonb_build_object('id',id,'date',to_char(day,'YYYY-MM-DD')) INTO t FROM finance_private.transactions WHERE id='legacy';
 IF NOT finance_private.valid_state(s) OR NOT finance_private.valid_transaction(t,s) THEN RAISE EXCEPTION 'Legacy rejected'; END IF;
 IF NOT finance_private.valid_transaction(t||'{"amount":0.01}',s) OR NOT finance_private.valid_transaction(t||'{"amount":1234.56}',s) OR finance_private.valid_transaction(t||'{"amount":0}',s) OR finance_private.valid_transaction(t||'{"amount":1.001}',s) OR finance_private.valid_transaction(t||'{"amount":"1.23"}',s) OR finance_private.valid_transaction(t||'{"amount":1000000000000.01}',s) THEN RAISE EXCEPTION 'Decimal validation failure'; END IF;
 IF NOT finance_private.valid_state(jsonb_set(s,'{accounts,0,opening}','-0.01')) OR finance_private.valid_state(jsonb_set(s,'{accounts,0,opening}','1.001')) THEN RAISE EXCEPTION 'Decimal opening failure'; END IF;
 IF finance_private.valid_transaction(t||'{"amount":1.01,"from":"missing"}',s) THEN RAISE EXCEPTION 'Account validation weakened'; END IF;
 INSERT INTO finance_private.transactions VALUES('w','fraction','2026-12-04',(t-'id'-'date')||'{"amount":1234.56}');
 SELECT sum((payload->>'amount')::numeric) INTO n FROM finance_private.transactions;
 IF n<>1334.56 OR (SELECT payload->>'amount' FROM finance_private.transactions WHERE id='legacy')<>'100' THEN RAISE EXCEPTION 'Precision or original data changed'; END IF;
END $test$;
