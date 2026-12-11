-- v0.27 candidate; isolated QA branch only until release approval.
-- No additional table, no persistent device identifier or auth-cookie modification.
-- A remembered proof remains bound to its original live Neon Auth session.
BEGIN;
CREATE OR REPLACE FUNCTION public.finance_mfa_status(sid uuid,proof text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); e timestamptz;
BEGIN
 IF a IS NULL OR finance_private.session_expires(sid,a) IS NULL THEN RAISE EXCEPTION 'Érvénytelen munkamenet' USING ERRCODE='42501'; END IF;
 IF finance_private.mfa_ok(proof) THEN
  SELECT p.expires_at INTO e FROM finance_private.mfa_proofs p WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256');
 END IF;
 RETURN jsonb_build_object('enabled',coalesce((SELECT f.enabled FROM finance_private.mfa_factors f WHERE f.user_id=a),false),'authorized',e IS NOT NULL,'expires_at',e,'rememberSupported',true);
END $$;
CREATE FUNCTION public.finance_mfa_remember(sid uuid,proof text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); e timestamptz; result_exp timestamptz;
BEGIN
 e:=finance_private.session_expires(sid,a);
 IF a IS NULL OR e IS NULL OR NOT finance_private.mfa_ok(proof) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 UPDATE finance_private.mfa_proofs p SET expires_at=least(e,now()+interval '30 days')
 WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256') AND p.expires_at>now()
 RETURNING p.expires_at INTO result_exp;
 IF NOT FOUND THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('expires_at',result_exp);
END $$;
CREATE FUNCTION public.finance_mfa_sessions(sid uuid,proof text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); result jsonb;
BEGIN
 IF a IS NULL OR NOT finance_private.mfa_ok(proof) OR NOT EXISTS(SELECT 1 FROM finance_private.mfa_proofs p WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256')) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.session_id,'current',p.session_id=sid,'created_at',s."createdAt",'expires_at',least(p.expires_at,s."expiresAt")) ORDER BY (p.session_id=sid) DESC,s."createdAt" DESC),'[]'::jsonb) INTO result
 FROM finance_private.mfa_proofs p JOIN neon_auth.session s ON s.id=p.session_id AND s."userId"=a
 WHERE p.user_id=a AND p.expires_at>now() AND finance_private.session_expires(p.session_id,a) IS NOT NULL;
 RETURN result;
END $$;
CREATE FUNCTION public.finance_mfa_revoke(sid uuid,proof text,target uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); revoked boolean;
BEGIN
 IF a IS NULL OR NOT finance_private.mfa_ok(proof) OR NOT EXISTS(SELECT 1 FROM finance_private.mfa_proofs p WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256')) THEN RAISE EXCEPTION 'MFA_REQUIRED' USING ERRCODE='42501'; END IF;
 IF target IS NULL OR target=sid THEN RAISE EXCEPTION 'Ezen az eszközön a Kilépés gombot használd'; END IF;
 DELETE FROM finance_private.mfa_proofs p WHERE p.session_id=target AND p.user_id=a;
 revoked:=FOUND;
 RETURN jsonb_build_object('revoked',revoked);
END $$;
REVOKE ALL ON FUNCTION public.finance_mfa_remember(uuid,text),public.finance_mfa_sessions(uuid,text),public.finance_mfa_revoke(uuid,text,uuid) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION public.finance_mfa_remember(uuid,text),public.finance_mfa_sessions(uuid,text),public.finance_mfa_revoke(uuid,text,uuid) TO authenticated;
-- The old release-status whitelist would reject the three new authenticated RPCs.
-- Check exact signatures (not just names), and deny all other public finance RPCs.
CREATE OR REPLACE FUNCTION public.finance_release_status() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT has_schema_privilege('authenticated','finance_private','USAGE')
   AND NOT has_schema_privilege('anonymous','finance_private','USAGE')
   AND to_regclass('finance_private.personal_settings') IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname LIKE 'finance_%' AND (
       (has_function_privilege('authenticated',p.oid,'EXECUTE') AND p.oid NOT IN (
        'public.finance_mfa_status(uuid,text)'::regprocedure,
        'public.finance_mfa_begin(uuid)'::regprocedure,
        'public.finance_mfa_verify(uuid,text)'::regprocedure,
        'public.finance_mfa_signout(uuid,text)'::regprocedure,
        'public.finance_secure(text,jsonb,text)'::regprocedure,
        'public.finance_release_status()'::regprocedure,
        'public.finance_mfa_remember(uuid,text)'::regprocedure,
        'public.finance_mfa_sessions(uuid,text)'::regprocedure,
        'public.finance_mfa_revoke(uuid,text,uuid)'::regprocedure))
       OR (has_function_privilege('anonymous',p.oid,'EXECUTE') AND p.oid <> 'public.finance_release_status()'::regprocedure)
     )
   ) THEN '0.21-secure' ELSE 'NOT_READY' END
$$;
DO $$ BEGIN IF public.finance_release_status() <> '0.21-secure' THEN RAISE EXCEPTION 'Security cutover failed'; END IF; END $$;
COMMIT;
