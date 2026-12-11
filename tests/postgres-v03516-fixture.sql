-- Synthetic fixture only, NOT a production schema. Run in a freshly initialized local cluster.
\set ON_ERROR_STOP on
CREATE ROLE anonymous NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA neon_auth;
CREATE SCHEMA finance_private;
REVOKE ALL ON SCHEMA finance_private FROM PUBLIC,anonymous,authenticated;
CREATE EXTENSION pgcrypto WITH SCHEMA finance_private;
CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY);
CREATE TABLE finance_private.workspaces(id uuid PRIMARY KEY,archived_at timestamptz);
CREATE TABLE finance_private.qa_access(user_id uuid,w uuid,role text,PRIMARY KEY(user_id,w));
CREATE TABLE finance_private.backup_master(singleton boolean PRIMARY KEY CHECK(singleton),encryption_key text NOT NULL);
INSERT INTO finance_private.backup_master VALUES(true,'synthetic-QA-key-NOT-production-03712832634812634789');
CREATE TABLE finance_private.transactions(workspace_id uuid,id uuid,day date,payload jsonb,PRIMARY KEY(workspace_id,id));
CREATE FUNCTION finance_private.actor() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('qa.actor',true),'')::uuid$$;
CREATE FUNCTION finance_private.access_role(w uuid) RETURNS text LANGUAGE sql STABLE AS $$SELECT role FROM finance_private.qa_access WHERE user_id=finance_private.actor() AND qa_access.w=$1$$;
CREATE FUNCTION finance_private.mfa_ok(p text) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT coalesce(p='fixture-proof',false)$$;
CREATE FUNCTION public.finance_release_status() RETURNS text LANGUAGE sql AS $$SELECT '0.31-bound'::text$$;
CREATE FUNCTION public.finance_secure(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN IF NOT finance_private.mfa_ok(proof) THEN RAISE EXCEPTION 'fixture MFA'; END IF; RETURN jsonb_build_object('fixture',true); END $$;
REVOKE ALL ON FUNCTION public.finance_secure(text,jsonb,text) FROM PUBLIC,anonymous,authenticated;
INSERT INTO neon_auth."user" VALUES('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
INSERT INTO finance_private.workspaces(id) VALUES('33333333-3333-3333-3333-333333333333'),('44444444-4444-4444-4444-444444444444');
INSERT INTO finance_private.qa_access VALUES('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','owner'),('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','editor');
