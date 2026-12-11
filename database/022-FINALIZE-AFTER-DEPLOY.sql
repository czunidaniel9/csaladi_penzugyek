-- Run ONLY after confirming that the v0.21 static release is published.
-- No financial rows are removed or overwritten. The old v0.13 will cease working.
BEGIN;
DO $$ BEGIN IF public.finance_release_status() NOT IN ('0.21-staged','0.21-secure') THEN RAISE EXCEPTION 'Missing staged release'; END IF; END $$;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA finance_private FROM PUBLIC,anonymous,authenticated;
REVOKE USAGE ON SCHEMA finance_private FROM PUBLIC,anonymous,authenticated;
DO $$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure::text AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'finance_%' AND p.proname NOT IN ('finance_mfa_status','finance_mfa_begin','finance_mfa_verify','finance_mfa_signout','finance_secure','finance_release_status') LOOP EXECUTE 'REVOKE EXECUTE ON FUNCTION '||f.name||' FROM PUBLIC,anonymous,authenticated'; END LOOP; END $$;
DO $$ BEGIN IF public.finance_release_status()<>'0.21-secure' THEN RAISE EXCEPTION 'Security cutover failed'; END IF; END $$;
COMMIT;
