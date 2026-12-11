-- Apply after 025 and corrected 027, ONLY in isolated QA until release approval.
BEGIN;
CREATE OR REPLACE FUNCTION finance_private.backup_restore(w uuid,day0 date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE snap jsonb; master text; cipher bytea; snap_rev bigint; result jsonb;
BEGIN
 IF finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs tulajdonosi jogosultság' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM finance_private.workspaces WHERE id=w AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND OR finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 SELECT b.ciphertext,b.revision INTO cipher,snap_rev FROM finance_private.workspace_snapshots b WHERE b.workspace_id=w AND b.backup_day=day0 AND b.status='ready';
 IF cipher IS NULL THEN RAISE EXCEPTION 'A mentés nem érhető el'; END IF;
 SELECT encryption_key INTO master FROM finance_private.backup_master WHERE singleton;
 snap:=convert_from(finance_private.pgp_sym_decrypt_bytea(cipher,master),'UTF8')::jsonb;
 result:=finance_private.restore_copy_v025(w::text,snap_rev,snap->>'name',snap->>'mode',snap->'state');
 RETURN (result->>'id')::uuid;
END $$;
REVOKE ALL ON FUNCTION finance_private.backup_restore(uuid,date) FROM PUBLIC,anonymous,authenticated;
COMMIT;
