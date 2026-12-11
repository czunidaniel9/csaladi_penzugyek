-- Dedicated csaladi-penzugyek Neon database ONLY. Apply as one transaction, after verified backup.
BEGIN;
ALTER TABLE finance_private.workspaces ADD COLUMN IF NOT EXISTS archived_at timestamptz;
CREATE OR REPLACE FUNCTION finance_private.access_role(w uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN finance_private.actor() IS NULL OR NOT EXISTS(SELECT 1 FROM finance_private.workspaces x WHERE x.id=w AND x.archived_at IS NULL) THEN NULL
 WHEN EXISTS(SELECT 1 FROM finance_private.workspaces x WHERE x.id=w AND x.owner_id=finance_private.actor()) THEN 'owner'
 WHEN EXISTS(SELECT 1 FROM finance_private.platform_admin a WHERE a.user_id=finance_private.actor()) THEN 'superadmin'
 ELSE (SELECT m.role FROM finance_private.members m WHERE m.workspace_id=w AND m.user_id=finance_private.actor()) END
$$;
CREATE OR REPLACE FUNCTION finance_private.get_space(w uuid,known_rev bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r text; result jsonb; rec finance_private.workspaces%rowtype;
BEGIN
 IF finance_private.access_role(w) IS NULL THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 SELECT * INTO rec FROM finance_private.workspaces WHERE id=w FOR SHARE;
 r:=finance_private.access_role(w);
 IF NOT FOUND OR rec.archived_at IS NOT NULL OR r IS NULL THEN RAISE EXCEPTION 'Nincs hozzáférés' USING ERRCODE='42501'; END IF;
 IF known_rev=rec.revision THEN RETURN jsonb_build_object('unchanged',true,'revision',rec.revision,'role',r,'name',rec.name,'mode',rec.mode); END IF;
 IF r='superadmin' THEN INSERT INTO finance_private.audit_log(actor,workspace_id,action) VALUES(finance_private.actor(),w,'superadmin_read'); END IF;
 SELECT jsonb_build_object('state',rec.state || jsonb_build_object('transactions',coalesce(jsonb_agg(t.payload||jsonb_build_object('id',t.id,'date',to_char(t.day,'YYYY-MM-DD')) ORDER BY t.day,t.id),'[]'::jsonb)),'revision',rec.revision,'role',r,'name',rec.name,'mode',rec.mode) INTO result FROM finance_private.transactions t WHERE t.workspace_id=w;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION finance_private.pending_invites() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',w.name,'role',i.role)),'[]'::jsonb) FROM finance_private.invites i JOIN finance_private.workspaces w ON w.id=i.workspace_id JOIN neon_auth."user" u ON u.id=finance_private.actor() AND u."emailVerified" IS TRUE AND lower(u.email)=i.email WHERE i.expires_at>now() AND w.archived_at IS NULL
$$;
CREATE OR REPLACE FUNCTION finance_private.accept_invite(iid uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i finance_private.invites%rowtype;
BEGIN
 SELECT x.* INTO i FROM finance_private.invites x JOIN neon_auth."user" u ON u.id=finance_private.actor() AND u."emailVerified" IS TRUE AND lower(u.email)=x.email WHERE x.id=iid AND x.expires_at>now() FOR UPDATE OF x;
 IF NOT FOUND THEN RAISE EXCEPTION 'Érvénytelen vagy lejárt meghívó' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM finance_private.workspaces WHERE id=i.workspace_id AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'A tér nem elérhető' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM finance_private.workspaces WHERE id=i.workspace_id AND owner_id=finance_private.actor()) THEN
 INSERT INTO finance_private.members(workspace_id,user_id,role) VALUES(i.workspace_id,finance_private.actor(),i.role) ON CONFLICT(workspace_id,user_id) DO NOTHING; END IF;
 DELETE FROM finance_private.invites WHERE id=iid; RETURN i.workspace_id;
END $$;
CREATE OR REPLACE FUNCTION finance_private.archived_spaces() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'mode',w.mode,'revision',w.revision,'archived_at',w.archived_at) ORDER BY w.archived_at DESC),'[]'::jsonb) FROM finance_private.workspaces w WHERE w.owner_id=finance_private.actor() AND w.archived_at IS NOT NULL
$$;
CREATE OR REPLACE FUNCTION finance_private.set_space_archived(w uuid,rev bigint,archive boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid:=finance_private.actor(); rec finance_private.workspaces%rowtype;
BEGIN
 IF a IS NULL OR archive IS NULL OR rev IS NULL THEN RAISE EXCEPTION 'Érvénytelen kérés' USING ERRCODE='42501'; END IF;
 SELECT * INTO rec FROM finance_private.workspaces WHERE id=w AND owner_id=a FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nincs tulajdonosi jogosultság' USING ERRCODE='42501'; END IF;
 IF rec.revision<>rev THEN RAISE EXCEPTION 'A tér időközben megváltozott. Frissítsd a listát.' USING ERRCODE='40001'; END IF;
 IF (rec.archived_at IS NOT NULL)=archive THEN RETURN; END IF;
 UPDATE finance_private.workspaces SET archived_at=CASE WHEN archive THEN now() ELSE NULL END,revision=revision+1,updated_at=now() WHERE id=w;
 INSERT INTO finance_private.audit_log(actor,workspace_id,action) VALUES(a,w,CASE WHEN archive THEN 'space_archived' ELSE 'space_restored' END);
END $$;
CREATE OR REPLACE FUNCTION public.finance_archived_spaces() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT finance_private.archived_spaces() $$;
CREATE OR REPLACE FUNCTION public.finance_set_space_archived(w uuid,rev bigint,archive boolean) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT finance_private.set_space_archived(w,rev,archive) $$;
REVOKE ALL ON FUNCTION finance_private.archived_spaces(),finance_private.set_space_archived(uuid,bigint,boolean),public.finance_archived_spaces(),public.finance_set_space_archived(uuid,bigint,boolean) FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION finance_private.archived_spaces(),finance_private.set_space_archived(uuid,bigint,boolean),public.finance_archived_spaces(),public.finance_set_space_archived(uuid,bigint,boolean) TO authenticated;
COMMIT;
