-- Local synthetic only. Production validator definitions from read-only catalog inspection.
\set ON_ERROR_STOP on
CREATE SCHEMA finance_private;
CREATE TABLE finance_private.workspaces(id text PRIMARY KEY, state jsonb NOT NULL);
CREATE TABLE finance_private.transactions(workspace_id text NOT NULL,id text NOT NULL,day date NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(workspace_id,id));
CREATE FUNCTION finance_private.valid_state(s jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
begin
 if s is null or jsonb_typeof(s) is distinct from 'object' or s->'version' is distinct from '1'::jsonb or jsonb_typeof(s->'people') is distinct from 'array' or jsonb_typeof(s->'accounts') is distinct from 'array' or s ? 'transactions' then return false; end if;
 if octet_length(s::text)>250000 or jsonb_array_length(s->'people') not between 1 and 100 or jsonb_array_length(s->'accounts')>500 then return false; end if;
 if exists(select 1 from jsonb_array_elements(s->'people') p where coalesce(length(p->>'id'),0) not between 1 and 100 or coalesce(length(btrim(p->>'name')),0) not between 1 and 80) or (select count(distinct p->>'id') from jsonb_array_elements(s->'people') p)<>jsonb_array_length(s->'people') then return false; end if;
 if exists(select 1 from jsonb_array_elements(s->'accounts') a where jsonb_typeof(a->'opening') is distinct from 'number' or coalesce(length(a->>'id'),0) not between 1 and 100 or coalesce(length(btrim(a->>'name')),0) not between 1 and 120 or coalesce(a->>'kind','') not in ('cash','savings') or not exists(select 1 from jsonb_array_elements(s->'people') p where p->>'id'=a->>'owner') or coalesce(a->>'opening','') !~ '^-?[0-9]{1,13}$' or abs((a->>'opening')::numeric)>1000000000000) or (select count(distinct a->>'id') from jsonb_array_elements(s->'accounts') a)<>jsonb_array_length(s->'accounts') then return false; end if;
 return true;
end $function$;
CREATE FUNCTION finance_private.valid_transaction(t jsonb,s jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
declare typ text:=t->>'type'; f text; dest text; d date;
begin
 if jsonb_typeof(t) is distinct from 'object' or jsonb_typeof(t->'amount') is distinct from 'number' or jsonb_typeof(t->'id') is distinct from 'string' or jsonb_typeof(t->'date') is distinct from 'string' or jsonb_typeof(t->'name') is distinct from 'string' or jsonb_typeof(t->'category') is distinct from 'string' or jsonb_typeof(t->'note') is distinct from 'string' or (t - array['id','date','type','name','amount','status','fixed','category','note','from','to']) <> '{}'::jsonb or coalesce(length(t->>'id'),0) not between 1 and 100 or coalesce(length(btrim(t->>'name')),0) not between 1 and 200 or coalesce(length(t->>'category'),-1) not between 0 and 100 or coalesce(length(t->>'note'),-1) not between 0 and 2000 or jsonb_typeof(t->'fixed') is distinct from 'boolean' or coalesce(t->>'status','') not in ('paid','planned') or coalesce(typ,'') not in ('income','expense','save','withdraw','transfer') or coalesce(t->>'amount','') !~ '^[0-9]{1,13}$' or (t->>'amount')::numeric not between 1 and 1000000000000 or coalesce(t->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
 d:=(t->>'date')::date;
 if to_char(d,'YYYY-MM-DD')<>t->>'date' then return false; end if;
 select a->>'kind' into f from jsonb_array_elements(s->'accounts') a where a->>'id'=t->>'from';
 select a->>'kind' into dest from jsonb_array_elements(s->'accounts') a where a->>'id'=t->>'to';
 return coalesce(case typ when 'income' then t->>'from' is null and dest='cash' when 'expense' then t->>'to' is null and f='cash' when 'save' then f='cash' and dest='savings' when 'withdraw' then f='savings' and dest='cash' when 'transfer' then f=dest and t->>'from'<>t->>'to' else false end,false);
exception when others then return false;
end $function$;
REVOKE ALL ON SCHEMA finance_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA finance_private FROM PUBLIC;
INSERT INTO finance_private.workspaces VALUES ('w','{"version":1,"people":[{"id":"p","name":"Synthetic"}],"accounts":[{"id":"a","owner":"p","name":"Cash","kind":"cash","opening":1000}]}');
INSERT INTO finance_private.transactions VALUES('w','legacy','2026-12-04','{"type":"expense","name":"Synthetic","amount":100,"status":"paid","fixed":false,"category":"Test","note":"","from":"a","to":null}');
