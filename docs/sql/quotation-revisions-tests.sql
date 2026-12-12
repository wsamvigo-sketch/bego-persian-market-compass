-- BegoChand — executable audit tests for docs/sql/quotation-revisions-reference.sql.
-- Run only against a throwaway database. Prints one PASS/FAIL row per test.
\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS bg_test;
CREATE TABLE IF NOT EXISTS bg_test.results (n serial, test text, result text, detail text);
TRUNCATE bg_test.results;

-- Run SQL as a role; PASS if it fails with the expected SQLSTATE class prefix.
CREATE OR REPLACE FUNCTION bg_test.expect_fail(p_test text, p_role text, p_sql text, p_state text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_state text; v_msg text;
BEGIN
  BEGIN
    EXECUTE format('SET LOCAL ROLE %I', p_role);
    EXECUTE p_sql;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'statement unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
  END;
  RESET ROLE;
  INSERT INTO bg_test.results(test, result, detail)
  VALUES (p_test, CASE WHEN v_state LIKE p_state || '%' THEN 'PASS' ELSE 'FAIL' END, v_state || ': ' || v_msg);
END $$;

CREATE OR REPLACE FUNCTION bg_test.ok(p_test text, p_cond boolean, p_detail text DEFAULT '')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO bg_test.results(test, result, detail)
  VALUES (p_test, CASE WHEN p_cond THEN 'PASS' ELSE 'FAIL' END, p_detail);
$$;

CREATE OR REPLACE FUNCTION bg_test.h(t text) RETURNS bytea LANGUAGE sql AS $$ SELECT sha256(convert_to(t,'UTF8')) $$;

-- Fixture (illustrative identifiers only, not market data)
INSERT INTO assets(slug) VALUES ('usd'),('btc');
INSERT INTO market_types(code) VALUES ('ir_free'),('crypto_global');
INSERT INTO price_sources(code) VALUES ('src_a'),('src_b');
INSERT INTO currencies(code, iso_4217) VALUES ('IRR','IRR'),('IRT',NULL),('USD','USD');
INSERT INTO units(code) VALUES ('unit');
INSERT INTO source_licenses(source_id,status,may_store)
  SELECT id,'active',true FROM price_sources WHERE code='src_a';
INSERT INTO source_licenses(source_id,status,may_store)
  SELECT id,'active',false FROM price_sources WHERE code='src_b';

CREATE TEMP TABLE ids AS SELECT
  (SELECT id FROM assets WHERE slug='usd') a, (SELECT id FROM market_types WHERE code='ir_free') m,
  (SELECT id FROM price_sources WHERE code='src_a') s, (SELECT id FROM price_sources WHERE code='src_b') sb,
  (SELECT id FROM currencies WHERE code='IRR') irr, (SELECT id FROM currencies WHERE code='IRT') irt,
  (SELECT id FROM units WHERE code='unit') u,
  (SELECT l.id FROM source_licenses l JOIN price_sources p ON p.id=l.source_id WHERE p.code='src_a') lic,
  (SELECT l.id FROM source_licenses l JOIN price_sources p ON p.id=l.source_id WHERE p.code='src_b') lic_b;
GRANT SELECT ON ids TO service_role, anon, authenticated;

-- Everything below runs as service_role, exactly like the server would.
SET ROLE service_role;
CREATE TEMP TABLE q AS SELECT
  bg_register_quotation(a,m,s,'USD_IRR','bid',irr,u,'tehran','IR') q_bid,
  bg_register_quotation(a,m,s,'USD_IRR','ask',irr,u,'tehran','IR') q_ask,
  bg_register_quotation(a,m,s,'USD_IRR','bid',irt,u,'tehran','IR') q_irt,
  bg_register_quotation(a,m,s,'USD_IRR','bid',irr,u,'tehran','IR') q_bid_again
FROM ids;
RESET ROLE;
GRANT SELECT ON q TO service_role, anon, authenticated;

SELECT bg_test.ok('T01 create quotation: bid/ask/IRT get distinct ids, re-register is stable',
  q_bid <> q_ask AND q_bid <> q_irt AND q_ask <> q_irt AND q_bid = q_bid_again) FROM q;

-- T02 revision 0
SET ROLE service_role;
SELECT bg_append_original(q_bid,'evt-42','provider_event','2026-01-01 10:00Z',NULL,'2026-01-01 10:01Z',
  'orig-42',1000,'live',(SELECT lic FROM ids),bg_test.h('1000')) FROM q;
SELECT bg_append_original(q_bid,'evt-42','provider_event','2026-01-01 10:00Z',NULL,'2026-01-01 10:01Z',
  'orig-42',1000,'live',(SELECT lic FROM ids),bg_test.h('1000')) FROM q;   -- identical retry
RESET ROLE;
SELECT bg_test.ok('T02 revision 0 recorded once; identical retry is idempotent; no predecessor',
  (SELECT count(*) FROM price_observations WHERE observation_key='evt-42') = 1
  AND (SELECT previous_revision_id IS NULL AND revision_no = 0 FROM price_observations WHERE observation_key='evt-42'));
SELECT bg_test.ok('T02b current pointer = revision 0 of evt-42',
  (SELECT c.revision_id FROM current_prices c, q WHERE c.quotation_id=q.q_bid)
  = (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=0));
SELECT bg_test.expect_fail('T02c conflicting redelivery of revision 0 rejected','service_role',
  $$SELECT bg_append_original(q_bid,'evt-42','provider_event','2026-01-01 10:00Z',NULL,now(),'orig-42',999,'live',
    (SELECT lic FROM ids),bg_test.h('999')) FROM q$$,'23505');

-- T03 correction
SET ROLE service_role;
SELECT bg_append_revision(q_bid,'evt-42',0,'correction','corr-7','provider corrected bid','2026-01-01 10:04Z',
  1010,'live',(SELECT lic FROM ids),bg_test.h('1010')) FROM q;
RESET ROLE;
SELECT bg_test.ok('T03 correction = revision 1 pointing to revision 0; original value unchanged',
  (SELECT r1.previous_revision_id = r0.revision_id AND r1.revision_no = 1 AND r0.price_original = 1000
          AND r1.price_original = 1010 AND r1.provider_changed_at <> o.source_ts
   FROM price_observations r0, price_observations r1, observation_definitions o
   WHERE r0.observation_key='evt-42' AND r0.revision_no=0 AND r1.observation_key='evt-42' AND r1.revision_no=1
     AND o.observation_key='evt-42'));
SELECT bg_test.ok('T03b pointer moved to revision 1',
  (SELECT c.revision_id FROM current_prices c, q WHERE c.quotation_id=q.q_bid)
  = (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=1));

-- T04 duplicate correction
SET ROLE service_role;
SELECT bg_append_revision(q_bid,'evt-42',0,'correction','corr-7','provider corrected bid','2026-01-01 10:04Z',
  1010,'live',(SELECT lic FROM ids),bg_test.h('1010')) FROM q;   -- same command retried
RESET ROLE;
SELECT bg_test.ok('T04 same correction command retried: no extra revision',
  (SELECT count(*) FROM price_observations WHERE observation_key='evt-42') = 2);
SELECT bg_test.expect_fail('T04b same command with different content rejected','service_role',
  $$SELECT bg_append_revision(q_bid,'evt-42',0,'correction','corr-7','x',NULL,1020,'live',(SELECT lic FROM ids),bg_test.h('1020')) FROM q$$,'23505');
SELECT bg_test.expect_fail('T04c new correction based on stale head (expects 0) rejected','service_role',
  $$SELECT bg_append_revision(q_bid,'evt-42',0,'correction','corr-8','x',NULL,1020,'live',(SELECT lic FROM ids),bg_test.h('1020')) FROM q$$,'40001');

-- T05 fork attempts directly against the table (as the function owner, i.e. maximum app privilege)
SELECT bg_test.expect_fail('T05 second revision 1 (fork) rejected by unique key','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,previous_revision_id,
     revision_kind,change_reason,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT observation_id,quotation_id,observation_key,1,
      (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=0),
      'correction','fork','fork-1',1030,'live',license_id,bg_test.h('1030')
    FROM price_observations WHERE observation_key='evt-42' AND revision_no=1$$,'23505');
SELECT bg_test.expect_fail('T05b revision 3 skipping revision 2 rejected','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,previous_revision_id,
     revision_kind,change_reason,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT observation_id,quotation_id,observation_key,3,revision_id,'correction','gap','gap-1',1030,'live',
      license_id,bg_test.h('1030') FROM price_observations WHERE observation_key='evt-42' AND revision_no=1$$,'23');
SELECT bg_test.expect_fail('T05c revision >0 without predecessor rejected','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,
     revision_kind,change_reason,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT observation_id,quotation_id,observation_key,2,'correction','nopred','np-1',1030,'live',
      license_id,bg_test.h('1030') FROM price_observations WHERE observation_key='evt-42' AND revision_no=1$$,'23');
SELECT bg_test.expect_fail('T05d revision 0 with a predecessor rejected','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,previous_revision_id,
     revision_kind,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT observation_id,quotation_id,observation_key,0,revision_id,'original','p0',1,'live',
      license_id,bg_test.h('1') FROM price_observations WHERE observation_key='evt-42' AND revision_no=1$$,'23');

-- T05e predecessor from another event (same number) rejected
SET ROLE service_role;
SELECT bg_append_original(q_bid,'evt-10','provider_event','2026-01-01 09:00Z',NULL,'2026-01-01 09:01Z',
  'orig-10',990,'live',(SELECT lic FROM ids),bg_test.h('990')) FROM q;
RESET ROLE;
SELECT bg_test.expect_fail('T05e predecessor belonging to another event rejected','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,previous_revision_id,
     revision_kind,change_reason,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT o.observation_id,o.quotation_id,o.observation_key,1,
      (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=0),
      'correction','cross','cross-1',995,'live',(SELECT lic FROM ids),bg_test.h('995')
    FROM observation_definitions o WHERE o.observation_key='evt-10'$$,'23');

-- T06 late correction to older event does not outrank newer event
SET ROLE service_role;
SELECT bg_append_revision(q_bid,'evt-10',0,'correction','corr-10','late provider correction',now(),
  991,'live',(SELECT lic FROM ids),bg_test.h('991')) FROM q;
RESET ROLE;
SELECT bg_test.ok('T06 late correction of older event: pointer stays on newer event evt-42 rev 1',
  (SELECT c.revision_id FROM current_prices c, q WHERE c.quotation_id=q.q_bid)
  = (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=1));

-- T07 invalidation
SET ROLE service_role;
SELECT bg_append_revision(q_bid,'evt-42',1,'invalidation','inv-8','provider declared quote erroneous',now(),
  NULL,'unavailable',(SELECT lic FROM ids),bg_test.h('inv')) FROM q;
RESET ROLE;
SELECT bg_test.ok('T07 invalidation = revision 2 with NULL amount; revisions 0 and 1 unchanged',
  (SELECT price_original IS NULL AND status='unavailable' AND revision_no=2 FROM price_observations
    WHERE provider_change_key='inv-8')
  AND (SELECT price_original FROM price_observations WHERE observation_key='evt-42' AND revision_no=0) = 1000
  AND (SELECT price_original FROM price_observations WHERE observation_key='evt-42' AND revision_no=1) = 1010);
SELECT bg_test.ok('T07b invalidated event does not resurrect revisions 0/1; pointer falls back to older evt-10 head',
  (SELECT c.revision_id FROM current_prices c, q WHERE c.quotation_id=q.q_bid)
  = (SELECT revision_id FROM price_observations WHERE observation_key='evt-10' AND revision_no=1));
SELECT bg_test.expect_fail('T07c correction after invalidation requires explicit reinstatement','service_role',
  $$SELECT bg_append_revision(q_bid,'evt-42',2,'correction','corr-9','x',NULL,1011,'live',(SELECT lic FROM ids),bg_test.h('1011')) FROM q$$,'22023');
SELECT bg_test.expect_fail('T07d invalidation row carrying an amount rejected','bg_price_writer',
  $$INSERT INTO price_observations(observation_id,quotation_id,observation_key,revision_no,previous_revision_id,
     revision_kind,change_reason,provider_change_key,price_original,status,license_id,payload_hash)
    SELECT observation_id,quotation_id,observation_key,2,revision_id,'invalidation','bad','inv-x',5,'unavailable',
      license_id,bg_test.h('x') FROM price_observations WHERE observation_key='evt-10' AND revision_no=1$$,'23514');
SELECT bg_test.expect_fail('T07e NaN amount rejected','service_role',
  $$SELECT bg_append_original(q_ask,'evt-nan','provider_event',now(),NULL,now(),'o-nan','NaN','live',(SELECT lic FROM ids),bg_test.h('nan')) FROM q$$,'23514');

-- T08 equal and missing timestamps: deterministic ordering, no accidental duplicates
SET ROLE service_role;
SELECT bg_append_original(q_ask,'evt-a','provider_event','2026-01-01 12:00Z',NULL,now(),'o-a',2000,'live',(SELECT lic FROM ids),bg_test.h('a')) FROM q;
SELECT bg_append_original(q_ask,'evt-b','provider_event','2026-01-01 12:00Z',NULL,now(),'o-b',2001,'live',(SELECT lic FROM ids),bg_test.h('b')) FROM q;
SELECT bg_append_original(q_ask,'fetch-77:item-1','fetch_item',NULL,NULL,now(),'o-f1',2100,'delayed',(SELECT lic FROM ids),bg_test.h('f1')) FROM q;
SELECT bg_append_original(q_ask,'fetch-77:item-1','fetch_item',NULL,NULL,now(),'o-f1',2100,'delayed',(SELECT lic FROM ids),bg_test.h('f1')) FROM q;
RESET ROLE;
SELECT bg_test.ok('T08 equal timestamps: later-received event wins (receipt_ordinal); NULL-time event never outranks',
  (SELECT c.revision_id FROM current_prices c, q WHERE c.quotation_id=q.q_ask)
  = (SELECT revision_id FROM price_observations WHERE observation_key='evt-b'));
SELECT bg_test.ok('T08b missing source_ts retry with same fetch id is idempotent (one row)',
  (SELECT count(*) FROM observation_definitions WHERE observation_key='fetch-77:item-1') = 1);
SELECT bg_test.expect_fail('T08c timestamp_snapshot without source_ts rejected','service_role',
  $$SELECT bg_append_original(q_ask,'snap-x','timestamp_snapshot',NULL,NULL,now(),'o-sx',1,'delayed',(SELECT lic FROM ids),bg_test.h('sx')) FROM q$$,'23514');
SET ROLE service_role;
SELECT bg_append_original(q_ask,'snap-1','timestamp_snapshot','2026-01-01 13:00Z',NULL,now(),'o-s1',2200,'live',(SELECT lic FROM ids),bg_test.h('s1')) FROM q;
RESET ROLE;
SELECT bg_test.expect_fail('T08d second snapshot with same source_ts under a different key rejected','service_role',
  $$SELECT bg_append_original(q_ask,'snap-1-alias','timestamp_snapshot','2026-01-01 13:00Z',NULL,now(),'o-s2',2201,'live',(SELECT lic FROM ids),bg_test.h('s2')) FROM q$$,'23505');
SELECT bg_test.expect_fail('T08e storing data under a licence without storage right rejected','service_role',
  $$SELECT bg_append_original(bg_register_quotation(a,m,sb,'USD_IRR','bid',irr,u,'tehran','IR'),'b-1','provider_event',now(),NULL,now(),'o-b1',1,'live',lic_b,bg_test.h('b1')) FROM ids$$,'23514');

-- T09 unauthorized mutations
DO $$ DECLARE r text; t text; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    FOREACH t IN ARRAY ARRAY['quotation_definitions','observation_definitions','price_observations','current_prices'] LOOP
      PERFORM bg_test.expect_fail(format('T09 %s SELECT %s denied', r, t), r, format('SELECT 1 FROM public.%I', t), '42501');
      PERFORM bg_test.expect_fail(format('T09 %s UPDATE %s denied', r, t), r, format('UPDATE public.%I SET created_at = created_at', t), '42');
      PERFORM bg_test.expect_fail(format('T09 %s DELETE %s denied', r, t), r, format('DELETE FROM public.%I', t), '42501');
      PERFORM bg_test.expect_fail(format('T09 %s TRUNCATE %s denied', r, t), r, format('TRUNCATE public.%I', t), '42501');
    END LOOP;
    PERFORM bg_test.expect_fail(format('T09 %s INSERT price_observations denied', r), r,
      'INSERT INTO public.price_observations(revision_id) VALUES (gen_random_uuid())', '42501');
  END LOOP;
END $$;
SELECT bg_test.expect_fail('T09b anon cannot EXECUTE append functions','anon',
  $$SELECT bg_append_revision(NULL,NULL,0,'correction','c','r',NULL,1,'live',NULL,NULL)$$,'42501');
SELECT bg_test.expect_fail('T09c authenticated cannot EXECUTE append functions','authenticated',
  $$SELECT bg_append_original(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)$$,'42501');
-- Even the function-owner role cannot UPDATE/DELETE/TRUNCATE history (no grant + trigger).
SELECT bg_test.expect_fail('T09d bg_price_writer UPDATE history denied','bg_price_writer',
  'UPDATE public.price_observations SET price_original = 1', '42501');
SELECT bg_test.expect_fail('T09e bg_price_writer DELETE history denied','bg_price_writer',
  'DELETE FROM public.price_observations', '42501');
SELECT bg_test.expect_fail('T09f bg_price_writer TRUNCATE history denied','bg_price_writer',
  'TRUNCATE public.price_observations', '42501');
-- Defence in depth: simulate an accidental future GRANT ALL to service_role; triggers still block.
BEGIN;
GRANT ALL ON public.price_observations TO service_role;
SELECT bg_test.expect_fail('T09g after accidental GRANT ALL: service_role UPDATE blocked by trigger','service_role',
  'UPDATE public.price_observations SET price_original = 1', '42501');
SELECT bg_test.expect_fail('T09h after accidental GRANT ALL: service_role DELETE blocked by trigger','service_role',
  'DELETE FROM public.price_observations', '42501');
SELECT bg_test.expect_fail('T09i after accidental GRANT ALL: service_role TRUNCATE blocked by trigger','service_role',
  'TRUNCATE public.price_observations', '42501');
SELECT bg_test.expect_fail('T09j even table owner (postgres) UPDATE blocked by trigger','postgres',
  'UPDATE public.price_observations SET price_original = 1', '42501');
COMMIT;
REVOKE ALL ON public.price_observations FROM service_role;   -- restore audited state (results already stored)

-- T10 current_prices pointer safety
SELECT bg_test.expect_fail('T10 service_role cannot UPDATE pointer directly','service_role',
  $$UPDATE public.current_prices SET revision_id = NULL$$,'42501');
SELECT bg_test.expect_fail('T10b writer setting pointer to a non-head revision rejected by validator','bg_price_writer',
  $$UPDATE public.current_prices c SET revision_id =
      (SELECT revision_id FROM price_observations WHERE observation_key='evt-42' AND revision_no=0)
    FROM q WHERE c.quotation_id = q.q_bid$$,'23514');
SELECT bg_test.expect_fail('T10c pointer to a revision of another quotation rejected by FK','postgres',
  $$UPDATE public.current_prices c SET revision_id =
      (SELECT revision_id FROM price_observations WHERE observation_key='evt-a')
    FROM q WHERE c.quotation_id = q.q_bid$$,'23');
SELECT bg_test.expect_fail('T10d writer cannot DELETE pointer rows','bg_price_writer',
  'DELETE FROM public.current_prices','42501');
SELECT bg_test.ok('T10e every pointer equals the computed head',
  NOT EXISTS (SELECT 1 FROM current_prices c WHERE c.revision_id IS DISTINCT FROM bg_select_current(c.quotation_id)));
SELECT bg_test.ok('T10f current_prices has no amount column',
  NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='current_prices' AND column_name LIKE '%price%'));

-- T11 SECURITY DEFINER hygiene
SELECT bg_test.ok('T11 every SECURITY DEFINER function has a fixed search_path',
  NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef
      AND NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')));
SELECT bg_test.ok('T11b SECURITY DEFINER functions owned by non-superuser NOLOGIN bg_price_writer',
  NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_roles r ON r.oid=p.proowner
    WHERE n.nspname='public' AND p.prosecdef AND (r.rolname <> 'bg_price_writer' OR r.rolsuper OR r.rolcanlogin OR r.rolbypassrls)));
SELECT bg_test.ok('T11c anon/authenticated/PUBLIC can execute no bg_ function',
  NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname LIKE 'bg\_%'
      AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))));
SELECT bg_test.ok('T11d service_role can execute only the three write entry points',
  (SELECT array_agg(p.proname ORDER BY p.proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname LIKE 'bg\_%' AND has_function_privilege('service_role', p.oid, 'EXECUTE'))
  = ARRAY['bg_append_original','bg_append_revision','bg_register_quotation']::name[]);
SELECT bg_test.ok('T11e bg_price_writer has no UPDATE/DELETE/TRUNCATE on history tables',
  NOT has_table_privilege('bg_price_writer','public.price_observations','UPDATE,DELETE,TRUNCATE')
  AND NOT has_table_privilege('bg_price_writer','public.observation_definitions','UPDATE,DELETE,TRUNCATE')
  AND NOT has_table_privilege('bg_price_writer','public.quotation_definitions','UPDATE,DELETE,TRUNCATE'));

SELECT n, result, test FROM bg_test.results ORDER BY n;
SELECT result, count(*) FROM bg_test.results GROUP BY result;
