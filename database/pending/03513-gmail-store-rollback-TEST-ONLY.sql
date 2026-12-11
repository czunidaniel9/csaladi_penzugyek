-- QA ONLY. Keep all new archive and snapshot tables (including their data) for safe recovery.
-- Revert application to the previous frontend before using this rollback.
BEGIN;
DROP FUNCTION public.finance_secure(text,jsonb,text);
ALTER FUNCTION finance_private.finance_secure_before_gmail_v03513(text,jsonb,text) RENAME TO finance_secure;
ALTER FUNCTION finance_private.finance_secure(text,jsonb,text) SET SCHEMA public;
REVOKE ALL ON FUNCTION public.finance_secure(text,jsonb,text) FROM PUBLIC,anonymous,authenticated;
DO $$ BEGIN IF public.finance_release_status()<>'0.31-bound' THEN RAISE EXCEPTION 'Security rollback failed'; END IF; END $$;
COMMIT;
