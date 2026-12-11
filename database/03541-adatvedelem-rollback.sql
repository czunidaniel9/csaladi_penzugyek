-- Restores the exact definitions that 03541 replaced (stored by 03541 itself). One transaction. Data rows are not touched.
-- Stops without any change if one of the six functions was modified again after 03541 (a later fix would otherwise be silently undone).
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='10s';
DO $rollback$ DECLARE r record; BEGIN
 IF to_regclass('finance_private.schema_patch_03541') IS NULL THEN RAISE EXCEPTION 'STOP: a 03541 nincs telepitve.'; END IF;
 FOR r IN SELECT name FROM finance_private.schema_patch_03541 WHERE patched_md5 IS DISTINCT FROM md5(pg_get_functiondef(to_regprocedure(name))) LOOP
  RAISE EXCEPTION 'STOP: a(z) % a 03541 ota ujra megvaltozott; a visszaallitas ezt felulirna. Semmi nem valtozott.',r.name; END LOOP;
 FOR r IN SELECT definition FROM finance_private.schema_patch_03541 LOOP EXECUTE r.definition; END LOOP;
 ALTER TABLE finance_private.restore_receipts_v025 DROP COLUMN IF EXISTS restored_revision;
 DROP TABLE finance_private.schema_patch_03541;
 RAISE NOTICE 'PASS: 03541 visszaallitva.';
END $rollback$;
COMMIT;
