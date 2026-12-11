-- Restore the original dispatcher, not the database data. Leave restored spaces and receipt history intact.
BEGIN;
CREATE OR REPLACE FUNCTION public.finance_secure(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT finance_private.mfa_ok(proof) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(args) IS DISTINCT FROM 'object' OR octet_length(args::text)>21000000 THEN RAISE EXCEPTION 'Érvénytelen kérés'; END IF;
 CASE op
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
