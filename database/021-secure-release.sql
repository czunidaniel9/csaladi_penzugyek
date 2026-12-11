-- Dedicated finance database only. Run after 014-archival.sql, with a verified backup.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA finance_private;
CREATE TABLE finance_private.mfa_master(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), encryption_key text NOT NULL);
INSERT INTO finance_private.mfa_master(encryption_key) VALUES(encode(finance_private.gen_random_bytes(32),'hex'));
CREATE TABLE finance_private.mfa_factors(user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,seed_cipher bytea NOT NULL,enabled boolean NOT NULL DEFAULT false,pending_session uuid,pending_until timestamptz,last_step bigint NOT NULL DEFAULT -1,failures integer NOT NULL DEFAULT 0 CHECK(failures>=0),locked_until timestamptz,recovery_hashes bytea[] NOT NULL DEFAULT '{}');
CREATE TABLE finance_private.mfa_proofs(session_id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,proof_hash bytea UNIQUE NOT NULL,expires_at timestamptz NOT NULL);
ALTER TABLE finance_private.mfa_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_private.mfa_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_private.mfa_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.mfa_master,finance_private.mfa_factors,finance_private.mfa_proofs FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.session_expires(sid uuid,a uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT s."expiresAt" FROM neon_auth.session s WHERE s.id=sid AND s."userId"=a AND s."expiresAt">now() AND s."impersonatedBy" IS NULL $$;
CREATE FUNCTION finance_private.totp(seed bytea,step bigint,digits int DEFAULT 6) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$ DECLARE mac bytea; pos int; num bigint; BEGIN IF step<0 OR digits NOT IN (6,8) OR octet_length(seed)<20 THEN RAISE EXCEPTION 'Invalid TOTP input'; END IF; mac:=finance_private.hmac(int8send(step),seed,'sha1'); pos:=get_byte(mac,19)&15; num:=((get_byte(mac,pos)&127)::bigint<<24)|(get_byte(mac,pos+1)::bigint<<16)|(get_byte(mac,pos+2)::bigint<<8)|get_byte(mac,pos+3)::bigint; RETURN lpad((num % CASE digits WHEN 6 THEN 1000000 ELSE 100000000 END)::text,digits,'0'); END $$;
CREATE FUNCTION finance_private.mfa_ok(proof text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce(proof ~ '^[0-9a-f]{64}$',false) AND EXISTS(SELECT 1 FROM finance_private.mfa_proofs p JOIN finance_private.mfa_factors f ON f.user_id=p.user_id AND f.enabled WHERE p.user_id=finance_private.actor() AND p.proof_hash=finance_private.digest(proof,'sha256') AND p.expires_at>now() AND finance_private.session_expires(p.session_id,p.user_id) IS NOT NULL) $$;
CREATE FUNCTION public.finance_mfa_status(sid uuid,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE a uuid:=finance_private.actor(); BEGIN IF a IS NULL OR finance_private.session_expires(sid,a) IS NULL THEN RAISE EXCEPTION 'Érvénytelen munkamenet' USING ERRCODE='42501'; END IF; RETURN jsonb_build_object('enabled',coalesce((SELECT f.enabled FROM finance_private.mfa_factors f WHERE f.user_id=a),false), 'authorized',finance_private.mfa_ok(proof) AND EXISTS(SELECT 1 FROM finance_private.mfa_proofs p WHERE p.session_id=sid AND p.user_id=a AND p.proof_hash=finance_private.digest(proof,'sha256'))); END $$;
CREATE FUNCTION public.finance_mfa_begin(sid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE a uuid:=finance_private.actor(); f finance_private.mfa_factors%rowtype; master text; seed bytea; BEGIN IF a IS NULL OR finance_private.session_expires(sid,a) IS NULL THEN RAISE EXCEPTION 'Érvénytelen munkamenet' USING ERRCODE='42501'; END IF; SELECT encryption_key INTO master FROM finance_private.mfa_master WHERE singleton; seed:=finance_private.gen_random_bytes(20); INSERT INTO finance_private.mfa_factors(user_id,seed_cipher,pending_session,pending_until) VALUES(a,finance_private.pgp_sym_encrypt_bytea(seed,master,'cipher-algo=aes256,compress-algo=0'),sid,now()+interval '10 minutes') ON CONFLICT(user_id) DO NOTHING; SELECT * INTO f FROM finance_private.mfa_factors WHERE user_id=a FOR UPDATE; IF f.enabled THEN RETURN jsonb_build_object('enabled',true); END IF; IF f.locked_until>now() THEN RETURN jsonb_build_object('enabled',false,'locked',true); END IF; IF f.pending_until IS NULL OR f.pending_until<=now() THEN UPDATE finance_private.mfa_factors SET seed_cipher=finance_private.pgp_sym_encrypt_bytea(seed,master,'cipher-algo=aes256,compress-algo=0'),pending_session=sid,pending_until=now()+interval '10 minutes' WHERE user_id=a; ELSIF f.pending_session IS DISTINCT FROM sid THEN RETURN jsonb_build_object('enabled',false,'pending_other_session',true); ELSE seed:=finance_private.pgp_sym_decrypt_bytea(f.seed_cipher,master); END IF; RETURN jsonb_build_object('enabled',false,'secret_hex',encode(seed,'hex')); END $$;
CREATE FUNCTION public.finance_mfa_verify(sid uuid,code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); f finance_private.mfa_factors%rowtype; master text; seed bytea; c bigint; k bigint; found_step bigint; code_hash bytea; rec text; rec_hashes bytea[]:='{}'; rec_codes text[]:='{}'; ok boolean:=false; p text; exp timestamptz; failed integer;
BEGIN
 exp:=finance_private.session_expires(sid,a); IF a IS NULL OR exp IS NULL THEN RAISE EXCEPTION 'Érvénytelen munkamenet' USING ERRCODE='42501'; END IF;
 SELECT * INTO f FROM finance_private.mfa_factors WHERE user_id=a FOR UPDATE; IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'enrollment_required',true); END IF;
 IF f.locked_until>now() THEN RETURN jsonb_build_object('ok',false,'locked',true); END IF;
 IF NOT f.enabled AND (f.pending_session IS DISTINCT FROM sid OR f.pending_until IS NULL OR f.pending_until<=now()) THEN RETURN jsonb_build_object('ok',false,'enrollment_required',true); END IF;
 code:=lower(btrim(coalesce(code,'')));
 IF code~'^[0-9]{6}$' THEN SELECT encryption_key INTO master FROM finance_private.mfa_master WHERE singleton; seed:=finance_private.pgp_sym_decrypt_bytea(f.seed_cipher,master); c:=floor(extract(epoch FROM clock_timestamp())/30)::bigint; FOR k IN c-1..c+1 LOOP IF k>f.last_step AND finance_private.totp(seed,k)=code THEN found_step:=k; END IF; END LOOP; ok:=found_step IS NOT NULL;
 ELSIF f.enabled AND code~'^[0-9a-f]{32}$' THEN code_hash:=finance_private.digest(code,'sha256');ok:=code_hash=ANY(f.recovery_hashes); END IF;
 IF NOT ok THEN failed:=least(f.failures+1,1000); UPDATE finance_private.mfa_factors SET failures=failed,locked_until=CASE WHEN failed>=5 THEN now()+interval '15 minutes' * power(2,least(6,(failed-5)/5)) ELSE NULL END WHERE user_id=a; RETURN jsonb_build_object('ok',false,'locked',failed>=5); END IF;
 IF NOT f.enabled THEN FOR k IN 1..8 LOOP rec:=encode(finance_private.gen_random_bytes(16),'hex');rec_codes:=array_append(rec_codes,rec);rec_hashes:=array_append(rec_hashes,finance_private.digest(rec,'sha256')); END LOOP; ELSE rec_hashes:=CASE WHEN code_hash IS NULL THEN f.recovery_hashes ELSE array_remove(f.recovery_hashes,code_hash) END; END IF;
 UPDATE finance_private.mfa_factors SET enabled=true,pending_session=NULL,pending_until=NULL,last_step=coalesce(found_step,f.last_step),failures=0,locked_until=NULL,recovery_hashes=rec_hashes WHERE user_id=a;
 p:=encode(finance_private.gen_random_bytes(32),'hex'); exp:=least(exp,now()+interval '8 hours');
 DELETE FROM finance_private.mfa_proofs WHERE user_id=a AND (expires_at<=now() OR finance_private.session_expires(session_id,a) IS NULL);
 INSERT INTO finance_private.mfa_proofs(session_id,user_id,proof_hash,expires_at) VALUES(sid,a,finance_private.digest(p,'sha256'),exp) ON CONFLICT(session_id) DO UPDATE SET proof_hash=excluded.proof_hash,expires_at=excluded.expires_at WHERE finance_private.mfa_proofs.user_id=a;
 RETURN jsonb_build_object('ok',true,'proof',p,'expires_at',exp,'recovery_codes',to_jsonb(rec_codes));
END $$;
CREATE FUNCTION public.finance_mfa_signout(sid uuid,proof text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN DELETE FROM finance_private.mfa_proofs WHERE session_id=sid AND user_id=finance_private.actor() AND proof_hash=finance_private.digest(proof,'sha256'); END $$;
ALTER TABLE finance_private.audit_log ADD COLUMN IF NOT EXISTS detail jsonb;
CREATE INDEX IF NOT EXISTS audit_workspace_recent ON finance_private.audit_log(workspace_id,at DESC,id DESC);
CREATE TABLE finance_private.backup_master(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), encryption_key text NOT NULL);
INSERT INTO finance_private.backup_master(encryption_key) VALUES(encode(finance_private.gen_random_bytes(32),'hex'));
CREATE TABLE finance_private.workspace_snapshots(workspace_id uuid NOT NULL REFERENCES finance_private.workspaces(id) ON DELETE CASCADE,backup_day date NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),revision bigint NOT NULL,ciphertext bytea,status text NOT NULL CHECK(status IN('ready','too_large')),PRIMARY KEY(workspace_id,backup_day),CHECK((ciphertext IS NOT NULL)=(status='ready')));
ALTER TABLE finance_private.backup_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_private.workspace_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.backup_master,finance_private.workspace_snapshots FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.backup_before_save(w uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE day0 date:=(now() AT TIME ZONE 'Europe/Budapest')::date; rec finance_private.workspaces%rowtype; snap jsonb; raw bytea; master text;
BEGIN
 SELECT * INTO rec FROM finance_private.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR rec.archived_at IS NOT NULL OR coalesce(finance_private.access_role(w),'') NOT IN('owner','editor') THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM finance_private.workspace_snapshots WHERE workspace_id=w AND backup_day=day0) THEN RETURN; END IF;
 SELECT jsonb_build_object('name',rec.name,'mode',rec.mode,'state',rec.state||jsonb_build_object('transactions',coalesce(jsonb_agg(t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')) ORDER BY t.day,t.id),'[]'::jsonb))) INTO snap FROM finance_private.transactions t WHERE t.workspace_id=w;
 raw:=convert_to(snap::text,'UTF8');
 IF octet_length(raw)>5000000 THEN INSERT INTO finance_private.workspace_snapshots(workspace_id,backup_day,revision,status) VALUES(w,day0,rec.revision,'too_large');
 ELSE SELECT encryption_key INTO master FROM finance_private.backup_master WHERE singleton; INSERT INTO finance_private.workspace_snapshots(workspace_id,backup_day,revision,ciphertext,status) VALUES(w,day0,rec.revision,finance_private.pgp_sym_encrypt_bytea(raw,master,'cipher-algo=aes256,compress-algo=1'),'ready'); END IF;
 DELETE FROM finance_private.workspace_snapshots s WHERE s.workspace_id=w AND s.backup_day NOT IN(SELECT z.backup_day FROM finance_private.workspace_snapshots z WHERE z.workspace_id=w ORDER BY z.backup_day DESC LIMIT 3);
END $$;
ALTER FUNCTION finance_private.save_delta(uuid,bigint,jsonb,jsonb,text[]) RENAME TO save_delta_v1;
CREATE FUNCTION finance_private.save_delta(w uuid,rev bigint,meta jsonb,upserts jsonb,deletes text[]) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r finance_private.workspaces%rowtype; newrev bigint;
BEGIN
 IF coalesce(finance_private.access_role(w),'') NOT IN('owner','editor') THEN RAISE EXCEPTION 'Nincs írási jogosultság' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(upserts) IS DISTINCT FROM 'array' OR deletes IS NULL THEN RAISE EXCEPTION 'Érvénytelen kérés'; END IF;
 SELECT * INTO r FROM finance_private.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR r.archived_at IS NOT NULL OR coalesce(finance_private.access_role(w),'') NOT IN('owner','editor') THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 IF rev IS NULL OR r.revision<>rev THEN RAISE EXCEPTION 'Ütközés: az adatokat másik eszköz módosította' USING ERRCODE='40001'; END IF;
 IF meta IS NOT NULL OR jsonb_array_length(upserts)>0 OR cardinality(deletes)>0 THEN PERFORM finance_private.backup_before_save(w); END IF;
 newrev:=finance_private.save_delta_v1(w,rev,meta,upserts,deletes);
 IF newrev<>rev THEN INSERT INTO finance_private.audit_log(actor,workspace_id,action,detail) VALUES(finance_private.actor(),w,'data_changed',jsonb_build_object('revision',newrev,'upserts',jsonb_array_length(upserts),'deletes',cardinality(deletes),'settings',meta IS NOT NULL)); END IF;
 RETURN newrev;
END $$;
CREATE FUNCTION finance_private.backup_list(w uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN IF finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs tulajdonosi jogosultság' USING ERRCODE='42501'; END IF; RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('day',b.backup_day,'at',b.created_at,'revision',b.revision,'status',b.status) ORDER BY b.backup_day DESC) FROM finance_private.workspace_snapshots b WHERE b.workspace_id=w),'[]'::jsonb); END $$;
CREATE FUNCTION finance_private.backup_restore(w uuid,day0 date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
CREATE FUNCTION finance_private.audit_history(w uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN IF finance_private.access_role(w) IS DISTINCT FROM 'owner' THEN RAISE EXCEPTION 'Nincs tulajdonosi jogosultság' USING ERRCODE='42501'; END IF; RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('at',a.at,'actor',coalesce(u.name,'Korábbi fiók'),'action',a.action,'detail',a.detail) ORDER BY a.at DESC,a.id DESC) FROM (SELECT * FROM finance_private.audit_log WHERE workspace_id=w ORDER BY at DESC,id DESC LIMIT 100) a LEFT JOIN neon_auth."user" u ON u.id=a.actor),'[]'::jsonb); END $$;
CREATE FUNCTION finance_private.audit_workspace_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE a uuid:=finance_private.actor(); BEGIN IF a IS NOT NULL THEN IF TG_OP='INSERT' THEN INSERT INTO finance_private.audit_log(actor,workspace_id,action) VALUES(a,NEW.id,'space_created'); ELSIF OLD.name IS DISTINCT FROM NEW.name OR OLD.mode IS DISTINCT FROM NEW.mode THEN INSERT INTO finance_private.audit_log(actor,workspace_id,action) VALUES(a,NEW.id,'space_settings_changed'); END IF; END IF; RETURN NEW; END $$;
CREATE TRIGGER workspace_change_audit AFTER INSERT OR UPDATE ON finance_private.workspaces FOR EACH ROW EXECUTE FUNCTION finance_private.audit_workspace_change();
CREATE FUNCTION finance_private.audit_access_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE a uuid:=finance_private.actor(); w uuid; BEGIN IF TG_OP='DELETE' THEN w:=OLD.workspace_id; ELSE w:=NEW.workspace_id; END IF; IF a IS NOT NULL THEN INSERT INTO finance_private.audit_log(actor,workspace_id,action) VALUES(a,w,CASE WHEN TG_TABLE_NAME='members' THEN 'member_' ELSE 'invite_' END||lower(TG_OP)); END IF; RETURN NULL; END $$;
CREATE TRIGGER member_change_audit AFTER INSERT OR UPDATE OR DELETE ON finance_private.members FOR EACH ROW EXECUTE FUNCTION finance_private.audit_access_change();
CREATE TRIGGER invite_change_audit AFTER INSERT OR UPDATE OR DELETE ON finance_private.invites FOR EACH ROW EXECUTE FUNCTION finance_private.audit_access_change();
-- Personal preferences are independent of shared workspaces. No PAN, CVV, PIN, password or mail token.
CREATE TABLE finance_private.personal_settings(user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,mail_address text NOT NULL DEFAULT '',cards jsonb NOT NULL DEFAULT '[]',revision bigint NOT NULL DEFAULT 0);
ALTER TABLE finance_private.personal_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance_private.personal_settings FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION finance_private.personal_get() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT jsonb_build_object('email',p.mail_address,'cards',p.cards,'revision',p.revision) FROM finance_private.personal_settings p WHERE p.user_id=finance_private.actor()),'{"email":"","cards":[],"revision":0}'::jsonb) $$;
CREATE FUNCTION finance_private.personal_save(e text,c jsonb,rev bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); r bigint;
BEGIN
 IF a IS NULL OR rev IS NULL THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 e:=lower(btrim(coalesce(e,'')));
 IF length(e)>254 OR (e<>'' AND e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Hibás e-mail-cím'; END IF;
 IF jsonb_typeof(c) IS DISTINCT FROM 'array' OR octet_length(c::text)>16000 THEN RAISE EXCEPTION 'Hibás kártyalista'; END IF;
 IF jsonb_array_length(c)>30 OR EXISTS(SELECT 1 FROM jsonb_array_elements(c) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR (x-ARRAY['id','bank','label','last4'])<>'{}'::jsonb OR coalesce(x->>'id','') !~ '^[a-zA-Z0-9-]{1,100}$' OR coalesce(length(btrim(x->>'bank')),0) NOT BETWEEN 1 AND 60 OR coalesce(length(btrim(x->>'label')),0) NOT BETWEEN 1 AND 80 OR coalesce(x->>'last4','') !~ '^[0-9]{4}$' OR (x->>'label')~ '[0-9][0-9 -]{10,}[0-9]' OR (x->>'bank')~ '[0-9][0-9 -]{10,}[0-9]') OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(c) x)<>jsonb_array_length(c) THEN RAISE EXCEPTION 'Csak banknév, megnevezés és az utolsó négy számjegy menthető'; END IF;
 INSERT INTO finance_private.personal_settings(user_id) VALUES(a) ON CONFLICT(user_id) DO NOTHING;
 UPDATE finance_private.personal_settings SET mail_address=e,cards=c,revision=revision+1 WHERE user_id=a AND revision=rev RETURNING revision INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'A beállításokat egy másik eszköz módosította. Frissíts.' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('email',e,'cards',c,'revision',r);
END $$;
CREATE FUNCTION public.finance_secure(op text,args jsonb,proof text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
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
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA finance_private FROM PUBLIC,anonymous,authenticated;
REVOKE USAGE ON SCHEMA finance_private FROM PUBLIC,anonymous,authenticated;
DO $$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure::text AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'finance_%' LOOP EXECUTE 'REVOKE EXECUTE ON FUNCTION '||f.name||' FROM PUBLIC,anonymous,authenticated'; END LOOP; END $$;
GRANT EXECUTE ON FUNCTION public.finance_mfa_status(uuid,text),public.finance_mfa_begin(uuid),public.finance_mfa_verify(uuid,text),public.finance_mfa_signout(uuid,text),public.finance_secure(text,jsonb,text) TO authenticated;
CREATE FUNCTION public.finance_release_status() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'finance_%' AND p.proname NOT IN ('finance_mfa_status','finance_mfa_begin','finance_mfa_verify','finance_mfa_signout','finance_secure','finance_release_status') AND has_function_privilege('authenticated',p.oid,'EXECUTE')) AND NOT has_schema_privilege('authenticated','finance_private','USAGE') AND to_regclass('finance_private.personal_settings') IS NOT NULL THEN '0.21-secure' ELSE 'NOT_READY' END $$;
REVOKE ALL ON FUNCTION public.finance_release_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finance_release_status() TO anonymous,authenticated;
COMMIT;
