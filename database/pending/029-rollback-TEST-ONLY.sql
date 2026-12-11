BEGIN;
CREATE OR REPLACE FUNCTION finance_private.backup_restore(w uuid,day0 date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE snap jsonb; master text; cipher bytea; restored uuid; tx jsonb;
BEGIN
 IF finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs tulajdonosi jogosultság' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM finance_private.workspaces WHERE id=w AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND OR finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 SELECT ciphertext INTO cipher FROM finance_private.workspace_snapshots WHERE workspace_id=w AND backup_day=day0 AND status='ready';
 IF cipher IS NULL THEN RAISE EXCEPTION 'A mentés nem érhető el'; END IF;
 SELECT encryption_key INTO master FROM finance_private.backup_master WHERE singleton;
 snap:=convert_from(finance_private.pgp_sym_decrypt_bytea(cipher,master),'UTF8')::jsonb;
 tx:=snap->'state'->'transactions';
 restored:=finance_private.create_space(left('Visszaállítás – '||(snap->>'name'),80),snap->>'mode',((snap->'state')-'transactions'::text)||jsonb_build_object('transactions','[]'::jsonb));
 IF jsonb_array_length(tx)>0 THEN PERFORM finance_private.save_delta_v1(restored,0,NULL,tx,ARRAY[]::text[]); END IF;
 INSERT INTO finance_private.audit_log(actor,workspace_id,action,detail) VALUES(finance_private.actor(),restored,'backup_restored',jsonb_build_object('backup_day',day0));
 RETURN restored;
END $$;
REVOKE ALL ON FUNCTION finance_private.backup_restore(uuid,date) FROM PUBLIC,anonymous,authenticated;
COMMIT;
