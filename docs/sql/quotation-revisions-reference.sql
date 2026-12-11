-- BegoChand — reference SQL for quotation identity, append-only revisions and current pointers.
-- AUDIT ARTIFACT ONLY. This is NOT a migration and has NOT been applied to the app's backend.
-- It was executed only in a throwaway local PostgreSQL 16 in the build sandbox, with stub
-- reference tables and simulated Supabase roles (anon, authenticated, service_role).
-- In the real migration, the stub section is replaced by the approved reference tables.

\set ON_ERROR_STOP on
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Simulated Supabase roles (exist already in Supabase) ----------
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  -- Dedicated function-owner roles: NOLOGIN, not superuser, no BYPASSRLS, no members.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='bg_price_writer') THEN CREATE ROLE bg_price_writer NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='bg_price_reader') THEN CREATE ROLE bg_price_reader NOLOGIN NOINHERIT; END IF;
END $$;
-- Supabase grants schema usage to these roles; mimic that so table/function privileges are what decide.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role, bg_price_writer, bg_price_reader;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- ---------- Stub reference tables (replaced by approved 001/003 migrations) ----------
CREATE TABLE public.assets        (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE);
CREATE TABLE public.market_types  (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE);
CREATE TABLE public.price_sources (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE);
CREATE TABLE public.currencies    (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE,
                                   iso_4217 char(3) UNIQUE);
CREATE TABLE public.units         (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE);
CREATE TABLE public.source_licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.price_sources(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('draft','active','suspended','expired','revoked')),
  may_store boolean NOT NULL DEFAULT false
);
-- The writer needs to read reference rows for validation.
GRANT SELECT ON public.assets, public.market_types, public.price_sources, public.currencies,
  public.units, public.source_licenses TO bg_price_writer;

-- ======================= 1. quotation_definitions =======================
CREATE TABLE public.quotation_definitions (
  quotation_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id                uuid NOT NULL REFERENCES public.assets(id)        ON DELETE RESTRICT,
  market_type_id          uuid NOT NULL REFERENCES public.market_types(id)  ON DELETE RESTRICT,
  source_id               uuid NOT NULL REFERENCES public.price_sources(id) ON DELETE RESTRICT,
  provider_instrument_key text COLLATE "C" NOT NULL CHECK (btrim(provider_instrument_key) <> ''),
  quote_type              text COLLATE "C" NOT NULL
                          CHECK (quote_type IN ('bid','ask','last','mid','reference','estimate','asking')),
  quote_currency_id       uuid NOT NULL REFERENCES public.currencies(id) ON DELETE RESTRICT,
  unit_id                 uuid NOT NULL REFERENCES public.units(id)      ON DELETE RESTRICT,
  venue_key               text COLLATE "C" NOT NULL CHECK (btrim(venue_key) <> ''),
  location_key            text COLLATE "C" NOT NULL CHECK (btrim(location_key) <> ''),
  specifications_key      text COLLATE "C" NOT NULL,   -- '' = no extra specifications (explicit, not NULL)
  specifications_version  smallint NOT NULL DEFAULT 1 CHECK (specifications_version = 1),
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_identity_uq UNIQUE (
    asset_id, market_type_id, source_id, provider_instrument_key, quote_type,
    quote_currency_id, unit_id, venue_key, location_key, specifications_key, specifications_version),
  CONSTRAINT quotation_key_size_ck CHECK (
    octet_length(provider_instrument_key) + octet_length(venue_key) + octet_length(location_key)
    + octet_length(specifications_key) <= 1024)
);
CREATE INDEX quotation_asset_market_ix   ON public.quotation_definitions (asset_id, market_type_id);
CREATE INDEX quotation_source_instr_ix   ON public.quotation_definitions (source_id, provider_instrument_key);
CREATE INDEX quotation_currency_ix       ON public.quotation_definitions (quote_currency_id);
CREATE INDEX quotation_unit_ix           ON public.quotation_definitions (unit_id);

-- ======================= 2. observation_definitions =======================
CREATE TABLE public.observation_definitions (
  observation_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id       uuid NOT NULL REFERENCES public.quotation_definitions(quotation_id) ON DELETE RESTRICT,
  observation_key    text COLLATE "C" NOT NULL
                     CHECK (btrim(observation_key) <> '' AND octet_length(observation_key) <= 512),
  identity_kind      text NOT NULL CHECK (identity_kind IN ('provider_event','timestamp_snapshot','fetch_item')),
  source_ts          timestamptz,                 -- NULL only when the provider gave no time
  provider_sequence  bigint,                      -- optional provider ordering for equal timestamps
  first_retrieved_at timestamptz NOT NULL,
  receipt_ordinal    bigint GENERATED ALWAYS AS IDENTITY,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT observation_event_uq      UNIQUE (quotation_id, observation_key),
  CONSTRAINT observation_reference_uq  UNIQUE (observation_id, quotation_id, observation_key),
  CONSTRAINT observation_receipt_uq    UNIQUE (receipt_ordinal),
  CONSTRAINT snapshot_needs_time_ck    CHECK (identity_kind <> 'timestamp_snapshot' OR source_ts IS NOT NULL)
);
CREATE UNIQUE INDEX observation_snapshot_time_uq
  ON public.observation_definitions (quotation_id, source_ts) WHERE identity_kind = 'timestamp_snapshot';
CREATE INDEX observation_order_ix
  ON public.observation_definitions (quotation_id, source_ts DESC NULLS LAST,
                                     provider_sequence DESC NULLS LAST, receipt_ordinal DESC);

-- ======================= 3. price_observations (revisions) =======================
CREATE TABLE public.price_observations (
  revision_id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  observation_id       uuid NOT NULL,
  quotation_id         uuid NOT NULL,
  observation_key      text COLLATE "C" NOT NULL,
  revision_no          integer NOT NULL CHECK (revision_no >= 0),
  previous_revision_id uuid,
  previous_revision_no integer GENERATED ALWAYS AS
                       (CASE WHEN revision_no = 0 THEN NULL ELSE revision_no - 1 END) STORED,
  revision_kind        text NOT NULL
                       CHECK (revision_kind IN ('original','correction','invalidation','withdrawal','reinstatement')),
  change_reason        text NOT NULL DEFAULT '',
  provider_change_key  text COLLATE "C" NOT NULL
                       CHECK (btrim(provider_change_key) <> '' AND octet_length(provider_change_key) <= 256),
  provider_changed_at  timestamptz,                          -- provider's correction time, if reported
  recorded_at          timestamptz NOT NULL DEFAULT clock_timestamp(),  -- our receipt of this revision
  price_original       numeric(38,12),                       -- NULL for invalidation/withdrawal/unavailable
  status               text NOT NULL CHECK (status IN ('live','delayed','stale','unavailable','estimated')),
  license_id           uuid NOT NULL REFERENCES public.source_licenses(id) ON DELETE RESTRICT,
  payload_hash         bytea NOT NULL CHECK (octet_length(payload_hash) = 32),

  CONSTRAINT revision_event_fk FOREIGN KEY (observation_id, quotation_id, observation_key)
    REFERENCES public.observation_definitions (observation_id, quotation_id, observation_key) ON DELETE RESTRICT,
  CONSTRAINT observation_revision_uq UNIQUE (quotation_id, observation_key, revision_no),
  CONSTRAINT revision_command_uq     UNIQUE (quotation_id, observation_key, provider_change_key),
  CONSTRAINT revision_reference_uq   UNIQUE (revision_id, quotation_id, observation_key, revision_no),
  CONSTRAINT revision_pointer_uq     UNIQUE (quotation_id, revision_id),
  -- Predecessor must be revision n-1 of the SAME quotation and SAME event. MATCH FULL: all four set or all NULL.
  CONSTRAINT revision_previous_fk FOREIGN KEY
    (previous_revision_id, quotation_id, observation_key, previous_revision_no)
    REFERENCES public.price_observations (revision_id, quotation_id, observation_key, revision_no)
    MATCH FULL ON DELETE RESTRICT,
  -- Revision 0 = original with no predecessor; >0 = non-original with predecessor and a reason.
  CONSTRAINT revision_shape_ck CHECK (
       (revision_no = 0 AND previous_revision_id IS NULL AND revision_kind = 'original')
    OR (revision_no > 0 AND previous_revision_id IS NOT NULL
        AND revision_kind <> 'original' AND btrim(change_reason) <> '')),
  -- Amount rules. NaN is rejected explicitly because PostgreSQL sorts NaN above every number.
  CONSTRAINT revision_amount_ck CHECK (
    CASE
      WHEN revision_kind IN ('invalidation','withdrawal')
        THEN price_original IS NULL AND status = 'unavailable'
      WHEN status = 'unavailable'
        THEN price_original IS NULL
      ELSE price_original IS NOT NULL AND price_original <> 'NaN'::numeric AND price_original > 0
    END)
);
CREATE UNIQUE INDEX revision_single_successor_uq
  ON public.price_observations (previous_revision_id) WHERE previous_revision_id IS NOT NULL;
CREATE INDEX revision_observation_ix ON public.price_observations (observation_id, revision_no DESC);
CREATE INDEX revision_license_ix     ON public.price_observations (license_id);

-- ======================= 4. current_prices (pointer only) =======================
CREATE TABLE public.current_prices (
  quotation_id uuid PRIMARY KEY REFERENCES public.quotation_definitions(quotation_id) ON DELETE RESTRICT,
  revision_id  uuid,          -- NULL = no eligible observation; no amount column exists
  refreshed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT current_same_quotation_fk FOREIGN KEY (quotation_id, revision_id)
    REFERENCES public.price_observations (quotation_id, revision_id) ON DELETE RESTRICT
);
CREATE INDEX current_revision_ix ON public.current_prices (revision_id);

-- ======================= 5. Locking helper =======================
-- One transaction-scoped advisory lock per quotation. Every write path takes it before reading the head.
CREATE FUNCTION public.bg_lock_quotation(p_quotation_id uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('bg_quotation:' || p_quotation_id::text, 0));
$$;

-- ======================= 6. Head selection (deterministic) =======================
-- Step 1: latest revision of EVERY event (terminal revisions included).
-- Step 2: drop events whose head is invalidation/withdrawal/unavailable.
-- Step 3: order: source_ts DESC NULLS LAST, provider_sequence DESC NULLS LAST, receipt_ordinal DESC (unique).
CREATE FUNCTION public.bg_select_current(p_quotation_id uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH heads AS (
    SELECT DISTINCT ON (r.observation_id) r.revision_id, r.observation_id, r.revision_kind, r.status
    FROM public.price_observations r
    WHERE r.quotation_id = p_quotation_id
    ORDER BY r.observation_id, r.revision_no DESC
  )
  SELECT h.revision_id
  FROM heads h JOIN public.observation_definitions o ON o.observation_id = h.observation_id
  WHERE h.revision_kind NOT IN ('invalidation','withdrawal') AND h.status <> 'unavailable'
  ORDER BY o.source_ts DESC NULLS LAST, o.provider_sequence DESC NULLS LAST, o.receipt_ordinal DESC
  LIMIT 1;
$$;

-- ======================= 7. Triggers =======================
CREATE FUNCTION public.bg_reject_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'immutable market history: % on % is forbidden', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['quotation_definitions','observation_definitions','price_observations'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION public.bg_reject_mutation()', t || '_no_update_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION public.bg_reject_mutation()', t || '_no_truncate', t);
  END LOOP;
END $$;
-- current_prices rows may be updated (pointer moves) but never deleted or truncated.
CREATE TRIGGER current_prices_no_delete BEFORE DELETE ON public.current_prices
  FOR EACH ROW EXECUTE FUNCTION public.bg_reject_mutation();
CREATE TRIGGER current_prices_no_truncate BEFORE TRUNCATE ON public.current_prices
  FOR EACH STATEMENT EXECUTE FUNCTION public.bg_reject_mutation();

-- Revision insert guard: lock, licence/source match, storage right, and head = n-1 (belt to the FK/unique).
CREATE FUNCTION public.bg_before_revision_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_head integer; v_ok boolean;
BEGIN
  PERFORM public.bg_lock_quotation(NEW.quotation_id);
  SELECT l.status = 'active' AND l.may_store AND l.source_id = q.source_id INTO v_ok
  FROM public.source_licenses l, public.quotation_definitions q
  WHERE l.id = NEW.license_id AND q.quotation_id = NEW.quotation_id;
  IF v_ok IS NOT TRUE THEN
    RAISE EXCEPTION 'licence does not permit storing data for this quotation' USING ERRCODE = 'check_violation';
  END IF;
  SELECT max(revision_no) INTO v_head FROM public.price_observations
  WHERE quotation_id = NEW.quotation_id AND observation_key = NEW.observation_key;
  IF NEW.revision_no <> COALESCE(v_head, -1) + 1 THEN
    RAISE EXCEPTION 'revision % is not the next revision (head %)', NEW.revision_no, v_head
      USING ERRCODE = 'unique_violation';
  END IF;
  NEW.recorded_at := pg_catalog.clock_timestamp();   -- callers cannot backdate receipt time
  RETURN NEW;
END $$;
CREATE TRIGGER price_observations_before_insert BEFORE INSERT ON public.price_observations
  FOR EACH ROW EXECUTE FUNCTION public.bg_before_revision_insert();

-- Pointer refresh after every revision insert, same transaction.
CREATE FUNCTION public.bg_after_revision_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.current_prices AS c (quotation_id, revision_id, refreshed_at)
  VALUES (NEW.quotation_id, public.bg_select_current(NEW.quotation_id), pg_catalog.clock_timestamp())
  ON CONFLICT (quotation_id) DO UPDATE
    SET revision_id = EXCLUDED.revision_id, refreshed_at = EXCLUDED.refreshed_at;
  RETURN NULL;
END $$;
CREATE TRIGGER price_observations_after_insert AFTER INSERT ON public.price_observations
  FOR EACH ROW EXECUTE FUNCTION public.bg_after_revision_insert();

-- Pointer validator: whoever writes current_prices, the value MUST equal the computed head.
CREATE FUNCTION public.bg_validate_pointer() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.revision_id IS DISTINCT FROM public.bg_select_current(NEW.quotation_id) THEN
    RAISE EXCEPTION 'current_prices must point to the latest valid revision' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER current_prices_validate BEFORE INSERT OR UPDATE ON public.current_prices
  FOR EACH ROW EXECUTE FUNCTION public.bg_validate_pointer();

-- ======================= 8. Write API (SECURITY DEFINER, owned by bg_price_writer) =======================
CREATE FUNCTION public.bg_register_quotation(
  p_asset_id uuid, p_market_type_id uuid, p_source_id uuid, p_instrument text, p_quote_type text,
  p_currency_id uuid, p_unit_id uuid, p_venue text, p_location text, p_specs text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  INSERT INTO public.quotation_definitions (asset_id, market_type_id, source_id, provider_instrument_key,
    quote_type, quote_currency_id, unit_id, venue_key, location_key, specifications_key)
  VALUES (p_asset_id, p_market_type_id, p_source_id, p_instrument, p_quote_type,
    p_currency_id, p_unit_id, p_venue, p_location, p_specs)
  ON CONFLICT ON CONSTRAINT quotation_identity_uq DO NOTHING
  RETURNING quotation_id INTO v_id;
  IF v_id IS NULL THEN
    SELECT quotation_id INTO STRICT v_id FROM public.quotation_definitions
    WHERE asset_id = p_asset_id AND market_type_id = p_market_type_id AND source_id = p_source_id
      AND provider_instrument_key = p_instrument AND quote_type = p_quote_type
      AND quote_currency_id = p_currency_id AND unit_id = p_unit_id AND venue_key = p_venue
      AND location_key = p_location AND specifications_key = p_specs AND specifications_version = 1;
  END IF;
  RETURN v_id;
END $$;

CREATE FUNCTION public.bg_append_original(
  p_quotation_id uuid, p_observation_key text, p_identity_kind text, p_source_ts timestamptz,
  p_provider_sequence bigint, p_retrieved_at timestamptz, p_command_key text,
  p_price numeric, p_status text, p_license_id uuid, p_payload_hash bytea)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_obs public.observation_definitions; v_rev public.price_observations;
BEGIN
  PERFORM public.bg_lock_quotation(p_quotation_id);
  SELECT * INTO v_obs FROM public.observation_definitions
  WHERE quotation_id = p_quotation_id AND observation_key = p_observation_key;
  IF FOUND THEN   -- retry: identical delivery returns the existing revision 0, anything else is a conflict
    SELECT * INTO STRICT v_rev FROM public.price_observations
    WHERE observation_id = v_obs.observation_id AND revision_no = 0;
    IF v_obs.identity_kind = p_identity_kind AND v_obs.source_ts IS NOT DISTINCT FROM p_source_ts
       AND v_rev.provider_change_key = p_command_key AND v_rev.payload_hash = p_payload_hash
       AND v_rev.price_original IS NOT DISTINCT FROM p_price AND v_rev.status = p_status THEN
      RETURN v_rev.revision_id;
    END IF;
    RAISE EXCEPTION 'conflicting delivery for existing observation %', p_observation_key
      USING ERRCODE = 'unique_violation';
  END IF;
  INSERT INTO public.observation_definitions (quotation_id, observation_key, identity_kind, source_ts,
    provider_sequence, first_retrieved_at)
  VALUES (p_quotation_id, p_observation_key, p_identity_kind, p_source_ts, p_provider_sequence, p_retrieved_at)
  RETURNING * INTO v_obs;
  INSERT INTO public.price_observations (observation_id, quotation_id, observation_key, revision_no,
    revision_kind, provider_change_key, price_original, status, license_id, payload_hash)
  VALUES (v_obs.observation_id, p_quotation_id, p_observation_key, 0,
    'original', p_command_key, p_price, p_status, p_license_id, p_payload_hash)
  RETURNING * INTO v_rev;
  RETURN v_rev.revision_id;
END $$;

CREATE FUNCTION public.bg_append_revision(
  p_quotation_id uuid, p_observation_key text, p_expected_revision_no integer, p_kind text,
  p_command_key text, p_reason text, p_provider_changed_at timestamptz,
  p_price numeric, p_status text, p_license_id uuid, p_payload_hash bytea)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_head public.price_observations; v_dup public.price_observations; v_new uuid;
BEGIN
  IF p_kind NOT IN ('correction','invalidation','withdrawal','reinstatement') THEN
    RAISE EXCEPTION 'unsupported revision kind %', p_kind USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'a reason is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.bg_lock_quotation(p_quotation_id);       -- serializes all writers of this quotation

  SELECT * INTO v_dup FROM public.price_observations
  WHERE quotation_id = p_quotation_id AND observation_key = p_observation_key
    AND provider_change_key = p_command_key;
  IF FOUND THEN    -- idempotent retry of the same command, or a conflict
    IF v_dup.revision_kind = p_kind AND v_dup.payload_hash = p_payload_hash
       AND v_dup.price_original IS NOT DISTINCT FROM p_price AND v_dup.status = p_status THEN
      RETURN v_dup.revision_id;
    END IF;
    RAISE EXCEPTION 'command % already used with different content', p_command_key
      USING ERRCODE = 'unique_violation';
  END IF;

  SELECT * INTO v_head FROM public.price_observations
  WHERE quotation_id = p_quotation_id AND observation_key = p_observation_key
  ORDER BY revision_no DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown observation %', p_observation_key USING ERRCODE = 'no_data_found';
  END IF;
  IF v_head.revision_no <> p_expected_revision_no THEN
    RAISE EXCEPTION 'stale head: expected %, actual %', p_expected_revision_no, v_head.revision_no
      USING ERRCODE = 'serialization_failure';
  END IF;
  IF p_kind = 'correction' AND v_head.revision_kind IN ('invalidation','withdrawal') THEN
    RAISE EXCEPTION 'event is invalidated/withdrawn; use an explicit reinstatement'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_kind = 'reinstatement' AND v_head.revision_kind NOT IN ('invalidation','withdrawal') THEN
    RAISE EXCEPTION 'only an invalidated/withdrawn event can be reinstated' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.price_observations (observation_id, quotation_id, observation_key, revision_no,
    previous_revision_id, revision_kind, change_reason, provider_change_key, provider_changed_at,
    price_original, status, license_id, payload_hash)
  VALUES (v_head.observation_id, p_quotation_id, p_observation_key, v_head.revision_no + 1,
    v_head.revision_id, p_kind, p_reason, p_command_key, p_provider_changed_at,
    CASE WHEN p_kind IN ('invalidation','withdrawal') THEN NULL ELSE p_price END,
    CASE WHEN p_kind IN ('invalidation','withdrawal') THEN 'unavailable' ELSE p_status END,
    p_license_id, p_payload_hash)
  RETURNING revision_id INTO v_new;
  RETURN v_new;
END $$;

-- ======================= 9. Ownership, grants, RLS =======================
-- Tables stay owned by the migration owner. Start from Supabase-like defaults, then revoke.
GRANT ALL ON public.quotation_definitions, public.observation_definitions, public.price_observations,
  public.current_prices TO anon, authenticated, service_role;           -- simulate Supabase default grants
REVOKE ALL ON public.quotation_definitions, public.observation_definitions, public.price_observations,
  public.current_prices FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT ON public.quotation_definitions, public.observation_definitions,
  public.price_observations TO bg_price_writer;
GRANT SELECT, INSERT, UPDATE ON public.current_prices TO bg_price_writer;   -- pointer only; no DELETE/TRUNCATE
GRANT SELECT ON public.quotation_definitions, public.observation_definitions,
  public.price_observations, public.current_prices TO bg_price_reader;

ALTER TABLE public.quotation_definitions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.observation_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_observations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_prices          ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['quotation_definitions','observation_definitions','price_observations','current_prices'] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO bg_price_writer, bg_price_reader USING (true)', t||'_internal_read', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO bg_price_writer WITH CHECK (true)', t||'_writer_insert', t);
  END LOOP;
END $$;
CREATE POLICY current_prices_writer_update ON public.current_prices
  FOR UPDATE TO bg_price_writer USING (true) WITH CHECK (true);
-- No UPDATE/DELETE policies on history tables, and no policies at all for anon/authenticated/service_role.

-- Functions: revoke everything, then grant only what is needed.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.bg_register_quotation(uuid,uuid,uuid,text,text,uuid,uuid,text,text,text) OWNER TO bg_price_writer;
ALTER FUNCTION public.bg_append_original(uuid,text,text,timestamptz,bigint,timestamptz,text,numeric,text,uuid,bytea) OWNER TO bg_price_writer;
ALTER FUNCTION public.bg_append_revision(uuid,text,integer,text,text,text,timestamptz,numeric,text,uuid,bytea) OWNER TO bg_price_writer;
-- Internal helpers called by the writer's functions and triggers:
GRANT EXECUTE ON FUNCTION public.bg_lock_quotation(uuid), public.bg_select_current(uuid) TO bg_price_writer, bg_price_reader;
-- Ingestion entry points: server-side service_role only.
GRANT EXECUTE ON FUNCTION
  public.bg_register_quotation(uuid,uuid,uuid,text,text,uuid,uuid,text,text,text),
  public.bg_append_original(uuid,text,text,timestamptz,bigint,timestamptz,text,numeric,text,uuid,bytea),
  public.bg_append_revision(uuid,text,integer,text,text,text,timestamptz,numeric,text,uuid,bytea)
  TO service_role;
-- Future functions must not become executable by default (Supabase grants EXECUTE to anon by default).
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
COMMIT;
