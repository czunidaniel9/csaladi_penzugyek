-- v0.31 candidate: apply only after 025, 027 and 029 on an isolated QA branch.
-- No token is returned or stored by these functions. The derived binding is a sensitive
-- bearer credential for this application, NOT a signed session claim in the provider JWT.
BEGIN;
CREATE FUNCTION finance_private.session_bound_v031(sid uuid,binding text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(binding ~ '^[0-9a-f]{64}$',false) AND EXISTS(
  SELECT 1 FROM neon_auth.session s
   WHERE s.id=sid AND s."userId"=finance_private.actor()
     AND s."expiresAt">now() AND s."impersonatedBy" IS NULL
     AND length(s.token) BETWEEN 32 AND 4096
     AND finance_private.digest('finance-session-v031:'||s.id::text||':'||s.token,'sha256')=CASE WHEN binding ~ '^[0-9a-f]{64}$' THEN decode(binding,'hex') ELSE NULL END)
$$;
REVOKE ALL ON FUNCTION finance_private.session_bound_v031(uuid,text) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION public.finance_bound(op text,args jsonb,sid uuid,binding text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); proof text;
BEGIN
 IF a IS NULL OR sid IS NULL OR NOT coalesce(binding ~ '^[0-9a-f]{64}$',false) THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='42501'; END IF;
 IF NOT finance_private.session_bound_v031(sid,binding) THEN RAISE EXCEPTION 'SESSION_REQUIRED' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(args) IS DISTINCT FROM 'object' OR octet_length(args::text)>21001000 OR (args ? 'sid' AND args->>'sid' IS DISTINCT FROM sid::text) THEN RAISE EXCEPTION 'Érvénytelen kérés'; END IF;
 proof:=args->>'proof';
 CASE op
 WHEN 'mfa_status' THEN RETURN public.finance_mfa_status(sid,proof);
 WHEN 'mfa_begin' THEN RETURN public.finance_mfa_begin(sid);
 WHEN 'mfa_verify' THEN RETURN public.finance_mfa_verify(sid,args->>'code');
 WHEN 'mfa_signout' THEN PERFORM public.finance_mfa_signout(sid,proof); RETURN 'null'::jsonb;
 ELSE
  IF NOT finance_private.mfa_ok(proof) OR NOT EXISTS(SELECT 1 FROM finance_private.mfa_proofs p WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256')) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
  CASE op
   WHEN 'mfa_remember' THEN RETURN public.finance_mfa_remember(sid,proof);
   WHEN 'mfa_sessions' THEN RETURN public.finance_mfa_sessions(sid,proof);
   WHEN 'mfa_revoke' THEN RETURN public.finance_mfa_revoke(sid,proof,(args->>'target')::uuid);
   WHEN 'secure' THEN RETURN public.finance_secure(args->>'op',args->'args',proof);
   ELSE RAISE EXCEPTION 'Ismeretlen művelet';
  END CASE;
 END CASE;
END $$;
REVOKE ALL ON FUNCTION public.finance_bound(text,jsonb,uuid,text) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION public.finance_bound(text,jsonb,uuid,text) TO authenticated;
-- These implementations are called only by finance_bound's trusted definer, never by API roles.
REVOKE ALL ON FUNCTION public.finance_mfa_status(uuid,text),public.finance_mfa_begin(uuid),public.finance_mfa_verify(uuid,text),public.finance_mfa_signout(uuid,text),public.finance_secure(text,jsonb,text),public.finance_mfa_remember(uuid,text),public.finance_mfa_sessions(uuid,text),public.finance_mfa_revoke(uuid,text,uuid) FROM PUBLIC,anonymous,authenticated;
CREATE OR REPLACE FUNCTION public.finance_release_status() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT has_schema_privilege('authenticated','finance_private','USAGE') AND NOT has_schema_privilege('anonymous','finance_private','USAGE')
   AND to_regclass('finance_private.personal_settings') IS NOT NULL
   AND has_function_privilege('authenticated','public.finance_bound(text,jsonb,uuid,text)','EXECUTE')
   AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'finance_%' AND (
    (has_function_privilege('authenticated',p.oid,'EXECUTE') AND p.oid NOT IN ('public.finance_bound(text,jsonb,uuid,text)'::regprocedure,'public.finance_release_status()'::regprocedure)) OR
    (has_function_privilege('anonymous',p.oid,'EXECUTE') AND p.oid<>'public.finance_release_status()'::regprocedure)))
 THEN '0.31-bound' ELSE 'NOT_READY' END
$$;
DO $$ BEGIN IF public.finance_release_status()<>'0.31-bound' THEN RAISE EXCEPTION 'Security cutover failed'; END IF; END $$;
COMMIT;
