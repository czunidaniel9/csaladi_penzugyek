-- Explicit rollback to v0.30 server contract; disables new binding, so only use with coordinated rollback of client.
BEGIN;
REVOKE ALL ON FUNCTION public.finance_bound(text,jsonb,uuid,text) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_mfa_status(uuid,text),public.finance_mfa_begin(uuid),public.finance_mfa_verify(uuid,text),public.finance_mfa_signout(uuid,text),public.finance_secure(text,jsonb,text),public.finance_mfa_remember(uuid,text),public.finance_mfa_sessions(uuid,text),public.finance_mfa_revoke(uuid,text,uuid) TO authenticated;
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
