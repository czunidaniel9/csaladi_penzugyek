-- v0.25 candidate: apply ONLY in an isolated test database first.
-- The public RPC signature stays unchanged; existing access checks remain in force.
BEGIN;
CREATE TABLE finance_private.restore_receipts_v025 (
 actor_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
 fingerprint bytea NOT NULL CHECK(octet_length(fingerprint)=32),
 restored_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,fingerprint)
);
ALTER TABLE finance_private.restore_receipts_v025 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.restore_receipts_v025 FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.full_archive_v025() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); is_admin boolean; result jsonb;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 is_admin:=EXISTS(SELECT 1 FROM finance_private.platform_admin pa WHERE pa.user_id=a);
 -- One MVCC statement snapshot for workspace state, transactions, audit and member metadata.
 WITH permitted AS MATERIALIZED (
  SELECT w.*,CASE WHEN w.owner_id=a THEN 'owner' WHEN is_admin THEN 'superadmin' ELSE finance_private.access_role(w.id) END AS access
  FROM finance_private.workspaces w
  WHERE (w.archived_at IS NULL AND finance_private.access_role(w.id) IS NOT NULL)
     OR (w.archived_at IS NOT NULL AND (w.owner_id=a OR is_admin))
 ), records AS (
  SELECT jsonb_build_object('id',p.id,'name',p.name,'mode',p.mode,'revision',p.revision,'role',p.access,
   'archivedAt',p.archived_at,'state',p.state||jsonb_build_object('transactions',
     coalesce((SELECT jsonb_agg(t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')) ORDER BY t.day,t.id) FROM finance_private.transactions t WHERE t.workspace_id=p.id),'[]'::jsonb)),
   'audit',CASE WHEN p.access IN('owner','superadmin') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id::text,'actorId',l.actor,'at',l.at,'action',l.action,'detail',l.detail) ORDER BY l.at,l.id) FROM finance_private.audit_log l WHERE l.workspace_id=p.id),'[]'::jsonb) ELSE NULL END,
   'members',CASE WHEN p.access IN('owner','superadmin') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('userId',m.user_id,'role',m.role) ORDER BY m.user_id) FROM finance_private.members m WHERE m.workspace_id=p.id),'[]'::jsonb) ELSE NULL END) AS entry,
   p.id
  FROM permitted p
 ) SELECT jsonb_build_object('format','csaladi-penzugyek-multi-space-v2','scope','authorized-history','exportedAt',statement_timestamp(),'spaces',coalesce(jsonb_agg(entry ORDER BY id),'[]'::jsonb)) INTO result FROM records;
 IF octet_length(result::text)>20*1024*1024 THEN RAISE EXCEPTION 'A teljes mentés túl nagy. Nem készült hiányos fájl.'; END IF;
 -- Log only the other-owned spaces actually present in this exact export. New audit events follow the exported snapshot.
 INSERT INTO finance_private.audit_log(actor,workspace_id,action,detail)
 SELECT a,(x->>'id')::uuid,'superadmin_export',jsonb_build_object('archived',x->'archivedAt'<>'null'::jsonb)
 FROM jsonb_array_elements(result->'spaces') x WHERE x->>'role'='superadmin';
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION finance_private.full_archive_v025() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.restore_copy_v025(source_id text,source_revision bigint,n text,m text,s jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); tx jsonb; canonical_state jsonb; fingerprint0 bytea; restored uuid;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 IF source_id IS NULL OR length(source_id) NOT BETWEEN 1 AND 100 OR source_revision IS NULL OR source_revision<0 OR source_revision>9007199254740991 OR coalesce(length(btrim(n)),0) NOT BETWEEN 1 AND 80 OR m IS NULL OR m NOT IN ('solo','couple','family') OR jsonb_typeof(s) IS DISTINCT FROM 'object' OR octet_length(s::text)>20000000 OR jsonb_typeof(s->'transactions') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Érvénytelen mentés'; END IF;
 tx:=s->'transactions';
 IF (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(tx) x)<>jsonb_array_length(tx) THEN RAISE EXCEPTION 'Duplikált tételazonosító'; END IF;
 SELECT (s-'transactions')||jsonb_build_object('transactions',coalesce(jsonb_agg(x ORDER BY x->>'id'),'[]'::jsonb)) INTO canonical_state FROM jsonb_array_elements(tx) x;
 fingerprint0:=finance_private.digest(jsonb_build_object('source',source_id,'state',canonical_state,'mode',m)::text,'sha256');
 -- Lock per actor+fingerprint: retries and concurrent tabs cannot create multiple copies.
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||encode(fingerprint0,'hex'),0));
 SELECT r.restored_id INTO restored FROM finance_private.restore_receipts_v025 r WHERE r.actor_id=a AND r.fingerprint=fingerprint0;
 IF FOUND THEN RETURN jsonb_build_object('id',restored,'reused',true); END IF;
 restored:=finance_private.create_space(left('Visszaállítás – '||btrim(n),80),m,(s-'transactions')||jsonb_build_object('transactions','[]'::jsonb));
 IF jsonb_array_length(tx)>0 THEN PERFORM finance_private.save_delta_v1(restored,0,NULL,tx,ARRAY[]::text[]); END IF;
 INSERT INTO finance_private.restore_receipts_v025(actor_id,fingerprint,restored_id) VALUES(a,fingerprint0,restored);
 INSERT INTO finance_private.audit_log(actor,workspace_id,action,detail) VALUES(a,restored,'backup_restored_copy',jsonb_build_object('source',source_id,'sourceRevision',source_revision));
 RETURN jsonb_build_object('id',restored,'reused',false);
END $$;
REVOKE ALL ON FUNCTION finance_private.restore_copy_v025(text,bigint,text,text,jsonb) FROM PUBLIC,anonymous,authenticated;
CREATE OR REPLACE FUNCTION public.finance_secure(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT finance_private.mfa_ok(proof) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(args) IS DISTINCT FROM 'object' OR octet_length(args::text)>21000000 THEN RAISE EXCEPTION 'Érvénytelen kérés'; END IF;
 CASE op
 WHEN 'history_capabilities_v025' THEN RETURN jsonb_build_object('version',1,'fullArchive',true,'restoreCopy',true);
 WHEN 'full_archive_v025' THEN RETURN finance_private.full_archive_v025();
 WHEN 'restore_copy_v025' THEN RETURN finance_private.restore_copy_v025(args->>'source_id',(args->>'source_revision')::bigint,args->>'n',args->>'m',args->'s');
 WHEN 'list_spaces' THEN RETURN finance_private.list_spaces();
 WHEN 'get_space' THEN RETURN finance_private.get_space((args->>'w')::uuid,(args->>'known_rev')::bigint);
 WHEN 'create_space' THEN RETURN to_jsonb(finance_private.create_space(args->>'n',args->>'m',args->'s'));
 WHEN 'save_delta' THEN IF jsonb_typeof(args->'deletes') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Érvénytelen törlési lista'; END IF; RETURN to_jsonb(finance_private.save_delta((args->>'w')::uuid,(args->>'rev')::bigint,nullif(args->'meta','null'::jsonb),args->'upserts',ARRAY(SELECT jsonb_array_elements_text(args->'deletes'))));
 WHEN 'pending_invites' THEN RETURN finance_private.pending_invites();
 WHEN 'accept_invite' THEN RETURN to_jsonb(finance_private.accept_invite((args->>'iid')::uuid));
 WHEN 'members_list' THEN RETURN finance_private.members_list((args->>'w')::uuid);
 WHEN 'sent_invites' THEN RETURN finance_private.sent_invites((args->>'w')::uuid);
 WHEN 'invite' THEN PERFORM finance_private.invite((args->>'w')::uuid,args->>'e',args->>'r');
 WHEN 'cancel_invite' THEN PERFORM finance_private.cancel_invite((args->>'w')::uuid,(args->>'iid')::uuid);
 WHEN 'change_member' THEN PERFORM finance_private.change_member((args->>'w')::uuid,(args->>'u')::uuid,args->>'r');
 WHEN 'update_space' THEN PERFORM finance_private.update_space((args->>'w')::uuid,args->>'n',args->>'m');
 WHEN 'archived_spaces' THEN RETURN finance_private.archived_spaces();
 WHEN 'set_space_archived' THEN PERFORM finance_private.set_space_archived((args->>'w')::uuid,(args->>'rev')::bigint,(args->>'archive')::boolean);
 WHEN 'backup_list' THEN RETURN finance_private.backup_list((args->>'w')::uuid);
 WHEN 'backup_restore' THEN RETURN to_jsonb(finance_private.backup_restore((args->>'w')::uuid,(args->>'day')::date));
 WHEN 'audit_history' THEN RETURN finance_private.audit_history((args->>'w')::uuid);
 WHEN 'personal_get' THEN RETURN finance_private.personal_get();
 WHEN 'personal_save' THEN RETURN finance_private.personal_save(args->>'email',args->'cards',(args->>'revision')::bigint);
 ELSE RAISE EXCEPTION 'Ismeretlen művelet'; END CASE;
 RETURN 'null'::jsonb;
END $$;
REVOKE ALL ON FUNCTION public.finance_secure(text,jsonb,text) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION public.finance_secure(text,jsonb,text) TO authenticated;
COMMIT;
