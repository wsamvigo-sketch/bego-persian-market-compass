# BegoChand — Database schema v4 (planning, NOT applied)

Status: planning draft for explicit owner approval. This document authorizes no database or Cloud changes.
Conventions: `uuid` PKs (`gen_random_uuid()`), money `numeric(38,12)`, timestamps `timestamptz`,
every table has `created_at timestamptz not null default now()`. RLS on every table.

## 1. Currencies and units

### currencies
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| code | text not null UNIQUE | internal code: `IRR`, `IRT`, `USD`, `BTC`… |
| iso_4217 | char(3) null UNIQUE | `IRR` for Rial; **NULL for Toman** |
| kind | text not null CHECK in ('fiat','crypto','display_unit') | Toman = `display_unit` |
| is_iso | boolean GENERATED (iso_4217 is not null) | |
| name_fa, name_en | text not null | |
| minor_digits | smallint not null CHECK 0..18 | |
CHECK: `kind <> 'display_unit' or iso_4217 is null`. Toman row: code `IRT` (internal, non-ISO), kind `display_unit`.

### currency_conversions (auditable fixed ratios only)
| id uuid PK | from_currency_id FK currencies | to_currency_id FK currencies | factor numeric(38,12) not null CHECK > 0 | basis text not null (e.g. 'definition: 1 IRT = 10 IRR') | valid_from timestamptz not null | valid_to timestamptz null | approved_by uuid FK auth.users null |
UNIQUE (from_currency_id, to_currency_id, valid_from); CHECK from <> to; CHECK valid_to is null or valid_to > valid_from.
Only definitional ratios live here (IRT↔IRR). Market FX rates are prices, never conversions.
Conversion happens only in the read function `convert_amount()` which returns the factor row id used;
stored prices keep their original currency. Nothing converts implicitly.

### units
| id uuid PK | code text UNIQUE ('gram','mesghal','troy_ounce','coin','vehicle','unit') | dimension text CHECK in ('mass','count') | name_fa text | to_base_factor numeric(38,12) null (grams for mass) |

## 2. Reference
- **countries**: `iso_3166 char(2) PK`, name_fa, name_en.
- **asset_categories**: `key text PK CHECK in ('crypto','currency','gold','car')`, name_fa.
- **market_types**: id uuid PK, `code text UNIQUE` (`global_ref`, `ir_free`, `ir_official`, `ir_exchange_centre`, `ir_gold`, `car_factory`, `car_new_market`, `car_used_estimate`, `car_listing`, `crypto_global`), category_key FK, name_fa, `is_estimate boolean not null`.
- **assets**: id uuid PK, `slug text UNIQUE` (matches frontend `Asset.id`), category_key FK, symbol, name_fa, name_en, iso_currency_id FK currencies null, country FK null, `is_active boolean default true`, `keywords text[]`, `group_key text`.
  Symbols are not unique identifiers (crypto tickers can collide). Keep slug UNIQUE; index (category_key, is_active). External provider identifiers belong to adapter mappings.

## 3. Sources and licences
- **price_sources**: id uuid PK, `code text UNIQUE`, name_fa, website, `adapter text not null`, `rate_limit_per_min int CHECK > 0`, `is_enabled boolean default false`.
- **source_licenses**:
| column | type |
|---|---|
| id | uuid PK |
| source_id | FK price_sources not null |
| status | text CHECK in ('draft','active','suspended','expired','revoked') |
| may_fetch, may_store, may_display_public, may_redistribute | boolean not null default false |
| display_delay_seconds | int not null default 0 CHECK >= 0 |
| attribution_required | boolean not null |
| attribution_text_fa | text, CHECK (not attribution_required or attribution_text_fa is not null) |
| valid_from | timestamptz not null |
| valid_to | timestamptz null, CHECK > valid_from |
| contract_ref | text (private) |
| verified_by | uuid FK auth.users null |
Permissions are independent contractual rights, not inferred implications. Fetch/store/display/redistribution gates are checked separately; lack of storage permission prevents persistence even if display permission exists.
- **source_license_scopes**: license_id FK, category_key FK, market_type_id FK null (null = whole category). UNIQUE(license_id, category_key, market_type_id) NULLS NOT DISTINCT.
- Function `is_publicly_displayable(source_id, market_type_id, at timestamptz) returns boolean` (stable, security definer): an `active` licence whose period covers `at`, may_display_public, and a scope covering the market. A subscription row alone grants nothing; every flag defaults false.

## 4. Prices — verified identity and append-only revision design

**Design verification only, not a database test.** The earlier wide composite quotation key and separate mutable flag interpretation are replaced by the model below. All SQL here is illustrative documentation, not an executable migration; prerequisite reference tables and dedicated NOLOGIN function-owner roles must be reviewed first. No objects have been created by this task.

```text
assets / markets / sources / currencies / units
                     ↓
          quotation_definitions (stable quotation_id)
                     ↓
          observation_definitions (stable observation_id)
                     ↓
          price_observations (append-only revisions)
                     ↑
          current_prices (one pointer per quotation)
```

### 4.1 quotation_definitions — one stable identity per distinct quotation

| Column | PostgreSQL type | Constraint / meaning |
|---|---|---|
| quotation_id | uuid | PK, default gen_random_uuid() |
| asset_id | uuid | NOT NULL FK assets(id), ON DELETE RESTRICT |
| market_type_id | uuid | NOT NULL FK market_types(id), ON DELETE RESTRICT |
| source_id | uuid | NOT NULL FK price_sources(id), ON DELETE RESTRICT |
| provider_instrument_key | text COLLATE "C" | NOT NULL, nonempty; provider's instrument ID, not ticker alone |
| quote_type | text COLLATE "C" | NOT NULL, CHECK IN ('bid','ask','last','mid','reference','estimate','asking'); never assume bid = ask |
| quote_currency_id | uuid | NOT NULL FK currencies(id), original quote currency |
| unit_id | uuid | NOT NULL FK units(id), original quote unit |
| venue_key | text COLLATE "C" | NOT NULL, nonempty, canonical venue identifier |
| location_key | text COLLATE "C" | NOT NULL, nonempty, canonical geography identifier |
| specifications_key | text COLLATE "C" | NOT NULL, canonical exact key for additional typed specifications |
| specifications_version | smallint | NOT NULL, initially 1; immutable canonicalization version |
| created_at | timestamptz | NOT NULL DEFAULT now() |

Natural UNIQUE key: all nine identity attributes (asset, market, source, instrument, quote type, currency, unit, venue, location) plus specifications_key and specifications_version. No identity column is nullable. `@not-applicable` is an explicit sentinel for a known inapplicable venue/location; genuine unknowns use a documented `@unknown` value and remain lower-quality. A later known location creates a new quotation, not a mutation of the old identity. Providers may not map distinct known venues to @unknown.

Extra specs (tenor, settlement basis, purity, contract maturity, vehicle cohort, tax inclusion, etc.) use a versioned, deterministic, length-prefixed encoding of sorted **typed** name/value pairs. Distinguish absent, unknown and not-applicable explicitly. The trusted registration function checks canonical encoding, dimensions and provider mapping. No JSONB equality or hash alone establishes uniqueness. JSONB may contain display metadata but no hidden identity fields. Reject unsupported specs instead of guessing.

Identities are immutable, including their asset/source/currency/unit. Provider renames/aliases resolve through a reviewed mapping to the same ID when semantics are unchanged; a real specification change creates a different ID. A maximum UTF-8 byte length (proposed 1,024 total for text key columns) bounds B-tree index size; registration rejects excessive keys. This is a planned operational bound to test on the selected PostgreSQL version, not a proven sizing benchmark.

```sql
-- Examples only; existing reference tables and bg_price_writer/bg_price_reader roles assumed.
CREATE TABLE public.quotation_definitions (
  quotation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES public.assets(id) ON DELETE RESTRICT,
  market_type_id uuid NOT NULL REFERENCES public.market_types(id) ON DELETE RESTRICT,
  source_id uuid NOT NULL REFERENCES public.price_sources(id) ON DELETE RESTRICT,
  provider_instrument_key text COLLATE "C" NOT NULL CHECK (btrim(provider_instrument_key) <> ''),
  quote_type text COLLATE "C" NOT NULL CHECK (quote_type IN ('bid','ask','last','mid','reference','estimate','asking')),
  quote_currency_id uuid NOT NULL REFERENCES public.currencies(id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE RESTRICT,
  venue_key text COLLATE "C" NOT NULL CHECK (btrim(venue_key) <> ''),
  location_key text COLLATE "C" NOT NULL CHECK (btrim(location_key) <> ''),
  specifications_key text COLLATE "C" NOT NULL,
  specifications_version smallint NOT NULL DEFAULT 1 CHECK (specifications_version = 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_identity_uq UNIQUE (
    asset_id, market_type_id, source_id, provider_instrument_key, quote_type,
    quote_currency_id, unit_id, venue_key, location_key,
    specifications_key, specifications_version
  ),
  CHECK (octet_length(provider_instrument_key) + octet_length(quote_type)
       + octet_length(venue_key) + octet_length(location_key)
       + octet_length(specifications_key) <= 1024)
);
GRANT SELECT, INSERT ON public.quotation_definitions TO bg_price_writer;
GRANT SELECT ON public.quotation_definitions TO bg_price_reader;
ALTER TABLE public.quotation_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY quotation_writer ON public.quotation_definitions
  FOR INSERT TO bg_price_writer WITH CHECK (true);
CREATE POLICY quotation_internal_read ON public.quotation_definitions
  FOR SELECT TO bg_price_writer, bg_price_reader USING (true);
CREATE INDEX quotation_asset_market_ix ON public.quotation_definitions(asset_id, market_type_id);
CREATE INDEX quotation_source_instrument_ix ON public.quotation_definitions(source_id, provider_instrument_key);
CREATE INDEX quotation_currency_ix ON public.quotation_definitions(quote_currency_id);
CREATE INDEX quotation_unit_ix ON public.quotation_definitions(unit_id);
-- No anon/authenticated table grants. These NOLOGIN roles have no application-user memberships.
```

### 4.2 observation_definitions — stable source event, not a revision

| Column | Type | Rule |
|---|---|---|
| observation_id | uuid | PK DEFAULT gen_random_uuid() |
| quotation_id | uuid | NOT NULL FK quotation_definitions, RESTRICT |
| observation_key | text COLLATE "C" | NOT NULL, nonempty, <= 512 bytes; canonical per-source event key |
| identity_kind | text | NOT NULL CHECK IN ('provider_event','timestamp_snapshot','fetch_item') |
| source_ts | timestamptz | NULL only when provider did not supply it; retained unchanged across revisions |
| first_retrieved_at | timestamptz | NOT NULL, frozen original successful retrieval time |
| receipt_ordinal | bigint | GENERATED ALWAYS AS IDENTITY UNIQUE; ordering for timestamp-less events only |
| created_at | timestamptz | NOT NULL DEFAULT now() |

UNIQUE(quotation_id, observation_key); also UNIQUE(observation_id, quotation_id, observation_key) for composite revision FK. CHECK identity_kind = timestamp_snapshot requires source_ts NOT NULL.

Stable observation keys:
- provider_event: exact provider event ID under this quotation. Multiple trades at the same timestamp are distinct events.
- timestamp_snapshot: exact UTC source instant, preserving supported source precision; partial UNIQUE(quotation_id,source_ts) WHERE identity_kind='timestamp_snapshot'. Do not impose this on trades/event feeds.
- fetch_item: durable successful-fetch ID + stable item ID from the persisted fetch manifest. All retries reuse that ID, original retrieval time and manifest. A genuinely new fetch is a new observation. Duplicate items with differing values in one snapshot are rejected as conflicts. Without a source event identity, identical content on separate fetches cannot prove it is the same source observation.

**PostgreSQL NULL behaviour:** ordinary UNIQUE permits multiple NULLs. Here the universal uniqueness columns quotation_id and observation_key are NOT NULL. The timestamp partial unique covers only timestamp_snapshot rows with a CHECK requiring source_ts; nullable source_ts therefore cannot bypass the universal key. No timestamp rounding, retrieval-now key regeneration or nullable composite key is used for idempotency. Missing timestamp data remains explicitly delayed/unavailable, never automatically live.

### 4.3 price_observations — append-only revisions

| Column | Type | Rule |
|---|---|---|
| revision_id | uuid | PK DEFAULT gen_random_uuid() |
| observation_id | uuid | NOT NULL; composite FK below enforces source event |
| quotation_id | uuid | NOT NULL; repeated only for enforceable keys/FKs |
| observation_key | text COLLATE "C" | NOT NULL; repeated only for enforceable keys/FKs |
| revision_no | integer | NOT NULL CHECK >= 0; 0 = original, subsequent revisions +1 |
| previous_revision_id | uuid | NULL only at revision 0; composite self-FK to immediately preceding revision |
| previous_revision_no | integer | GENERATED: NULL at 0, otherwise revision_no - 1 |
| revision_kind | text | CHECK IN ('original','correction','invalidation','withdrawal','reinstatement') |
| change_reason | text | nonempty required for every revision > 0 |
| provider_change_key | text COLLATE "C" | NOT NULL, stable idempotency key for this revision command |
| provider_corrected_at | timestamptz | NULL when provider does not report its correction/withdrawal time |
| recorded_at | timestamptz | NOT NULL DEFAULT clock_timestamp(); database receipt of this revision |
| price_original | numeric(38,12) | NULL for unavailable or terminal events; otherwise positive and finite |
| normalized_price | numeric(38,12) | optional, positive finite; original remains untouched |
| normalized_currency_id, normalized_unit_id | uuid | optional FKs currencies/units; set together with normalized_price |
| conversion_id | uuid | optional FK currency_conversions; explicit factor/version audit |
| license_id | uuid | NOT NULL FK source_licenses, RESTRICT; same source as quotation (trigger) |
| status | text | CHECK IN ('live','delayed','stale','unavailable','estimated'); production history excludes demo |
| quality | jsonb | NOT NULL DEFAULT '{}'; metadata only, never uniqueness |
| payload_hash | bytea | NOT NULL, exactly 32 bytes; diagnostic hash, not identity |
| ingestion_job_id | uuid | optional FK ingestion_jobs, RESTRICT |
| market_cap, volume_24h | numeric(38,2) | optional nonnegative finite |
| market_cap_currency_id | uuid | optional FK currencies |
| market_cap_source_ts | timestamptz | optional; required to rank market cap as fresh |
| provider_snapshot_key | text | optional coherent snapshot identity |

Every value revision stores a full normalized snapshot, not a delta that could lose original fields. Source observation time lives on observation_definitions; correction time lives on the revision and never changes source_ts. A provider changing the actual source observation instant creates a new event linked in private audit metadata, rather than silently changing stable event identity.

**Exact example constraints and indexes** (other payload-column CHECKs and FKs from the table above still apply):
```sql
-- In the observation_definitions CREATE TABLE:
CONSTRAINT observation_event_uq UNIQUE (quotation_id, observation_key),
CONSTRAINT observation_reference_uq UNIQUE (observation_id, quotation_id, observation_key),
CHECK (identity_kind <> 'timestamp_snapshot' OR source_ts IS NOT NULL)
-- After that table's least-privilege GRANTs, RLS and policies:
CREATE UNIQUE INDEX observation_snapshot_time_uq
  ON public.observation_definitions (quotation_id, source_ts)
  WHERE identity_kind = 'timestamp_snapshot';
CREATE INDEX observation_source_order_ix
  ON public.observation_definitions (quotation_id, source_ts DESC, observation_key)
  WHERE source_ts IS NOT NULL;
CREATE INDEX observation_receipt_order_ix
  ON public.observation_definitions (quotation_id, receipt_ordinal DESC)
  WHERE source_ts IS NULL;

-- In the price_observations CREATE TABLE:
CONSTRAINT revision_event_fk FOREIGN KEY (observation_id, quotation_id, observation_key)
  REFERENCES public.observation_definitions (observation_id, quotation_id, observation_key)
  ON DELETE RESTRICT,
CONSTRAINT observation_revision_uq UNIQUE (quotation_id, observation_key, revision_no),
CONSTRAINT revision_command_uq UNIQUE (quotation_id, observation_key, provider_change_key),
CONSTRAINT revision_reference_uq UNIQUE (revision_id, quotation_id, observation_key, revision_no),
CONSTRAINT revision_pointer_uq UNIQUE (quotation_id, revision_id),
previous_revision_no integer GENERATED ALWAYS AS
  (CASE WHEN revision_no = 0 THEN NULL ELSE revision_no - 1 END) STORED,
CONSTRAINT revision_previous_fk FOREIGN KEY
  (previous_revision_id, quotation_id, observation_key, previous_revision_no)
  REFERENCES public.price_observations
  (revision_id, quotation_id, observation_key, revision_no) ON DELETE RESTRICT,
CHECK ((revision_no = 0 AND previous_revision_id IS NULL AND revision_kind = 'original')
    OR (revision_no > 0 AND previous_revision_id IS NOT NULL
        AND revision_kind <> 'original' AND btrim(change_reason) <> ''))
-- change_reason is NOT NULL DEFAULT '' so SQL CHECK's UNKNOWN cannot admit a missing reason.
-- observation_key and provider_change_key are NOT NULL, nonempty, bounded texts.
CREATE UNIQUE INDEX revision_single_successor_uq
  ON public.price_observations (previous_revision_id)
  WHERE previous_revision_id IS NOT NULL;
-- observation_revision_uq supports retrieval of all revisions, newest revision_no first.
```

The composite predecessor FK enforces same quotation, same event and exactly n-1; it cannot reference a revision belonging to another quotation. The non-null predecessor CHECK prevents nullable FK bypass for revisions > 0. The unique successor index prevents branches. The revision unique key prevents concurrent insertion of two different values at revision 1. A command key retry returns the existing revision only if normalized semantic fields match; a differing payload produces a conflict and is never accepted as another correction automatically.

### 4.4 Database functions, locking and permissions

Proposed functions (signatures are contracts, bodies are not yet implemented):
- `register_quotation(input)` — trusted canonicalization and unique-key lookup/insert; conflicting mapping rejected.
- `append_original(quotation_id, observation_key, identity_kind, source_ts, fetch_manifest_id, payload, command_key)` — inserts immutable event definition and revision 0 atomically.
- `correct_observation(quotation_id, observation_key, expected_revision_no, command_key, reason, provider_corrected_at, full_payload)` — appends correction n+1 with predecessor FK.
- `invalidate_observation(quotation_id, observation_key, expected_revision_no, command_key, reason, provider_changed_at)` — appends invalidation n+1, no amount.
- `withdraw_observation(...)` — same, revision_kind withdrawal for provider retraction.
- `reinstate_observation(...)` — explicit reviewed full-value reinstatement revision; no deletion of a withdrawal.
- `refresh_current(quotation_id)` — internal trigger function, not publicly callable.

For every insert, a BEFORE INSERT trigger acquires a transaction-scoped advisory lock keyed by quotation_id. Hash collisions merely serialize unrelated quotations; constraints remain authoritative. All write paths use the same lock ordering (ascending quotation_id for batches). It validates revision_no = latest + 1, expected previous revision, event/source mapping, reason and timestamp rules, license storage permission, finite amounts and terminal-event NULL amount/status unavailable. Original and successor inserts under the same lock cannot race. Expected_revision_no prevents overwriting concurrent operator intent. The after-insert trigger refreshes current_prices in the same transaction. Conflicts roll back acceptance; the trusted caller records a redacted conflict in a separate transaction when needed.

The functions are SECURITY DEFINER owned by dedicated NOLOGIN `bg_price_writer`, with fixed schema-qualified search_path and no dynamic SQL. Provider ingestion EXECUTE is granted only to service_role (server-held credential). Admin corrections use a separate wrapper executable by authenticated only after auth.uid() and has_role checks, with audited actor; a caller-provided actor is never trusted. Internal functions/trigger functions are not RPC endpoints. Role memberships, CREATE schema privileges and schema ownership are not granted to app users.

For quotation_definitions, observation_definitions and price_observations, table grants are SELECT/INSERT to the dedicated writer, SELECT to the dedicated reader, and none directly to anon/authenticated/service_role. RLS enables internal SELECT and INSERT for those NOLOGIN roles only. The service_role bypasses RLS but **does not bypass revoked table privileges or mutation triggers**; its only approved write access is EXECUTE on validated functions. Identity sequence USAGE is granted only to writer where needed. Readers obtain public data solely through bounded licence-aware read functions.

```sql
-- Example for price_observations; repeat for both immutable definition tables.
REVOKE ALL ON public.price_observations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.price_observations TO bg_price_writer;
GRANT SELECT ON public.price_observations TO bg_price_reader;
ALTER TABLE public.price_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY revision_internal_read ON public.price_observations
  FOR SELECT TO bg_price_writer, bg_price_reader USING (true);
CREATE POLICY revision_internal_insert ON public.price_observations
  FOR INSERT TO bg_price_writer WITH CHECK (true);
-- No UPDATE/DELETE policy; no TRUNCATE privilege. Mutation guard also protects future accidental grants.

CREATE FUNCTION public.reject_price_history_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Immutable market history: % is forbidden', TG_OP;
END;
$$;
REVOKE ALL ON FUNCTION public.reject_price_history_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER price_revision_no_update_delete
  BEFORE UPDATE OR DELETE ON public.price_observations
  FOR EACH ROW EXECUTE FUNCTION public.reject_price_history_mutation();
CREATE TRIGGER price_revision_no_truncate
  BEFORE TRUNCATE ON public.price_observations
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_price_history_mutation();
-- Repeat these two triggers on quotation_definitions and observation_definitions.
-- Planned BEFORE INSERT enforce_revision_chain and AFTER INSERT refresh_current triggers
-- are mandatory parts of the future migration, not optional application conventions.
```

No separate price_observation_flags table is needed: invalidation, withdrawal and reinstatement are revisions in the same chain. `price_conflicts` remains private, append-only diagnostics (uuid PK, quotation_id FK, observation_key, existing_revision_id FK, command_key, sanitized incoming fields/hash, detected_at). It cannot itself modify history or make a value public.

### 4.5 current_prices — derived pointer only

| Column | Type | Rule |
|---|---|---|
| quotation_id | uuid | PK FK quotation_definitions, RESTRICT |
| revision_id | uuid | nullable; composite FK below ensures same quotation |
| refreshed_at | timestamptz | NOT NULL DEFAULT clock_timestamp() |

```sql
-- In current_prices CREATE TABLE (no price amount column):
CONSTRAINT current_same_quotation_fk FOREIGN KEY (quotation_id, revision_id)
  REFERENCES public.price_observations (quotation_id, revision_id) ON DELETE RESTRICT
-- Grant SELECT/INSERT/UPDATE only to dedicated pointer-function owner, not callers;
-- reader SELECT; RLS policies only for these NOLOGIN roles. No DELETE required: set NULL when unavailable.
```

NULL revision_id deliberately means no eligible current observation. For a non-null pointer, FK prevents cross-quotation references. The internal refresh function and a BEFORE INSERT/UPDATE pointer validator enforce the selected head; table FK alone cannot assert 'latest'.

Selection has two levels:
1. Select **highest revision_no of every event first**, including terminal revisions.
2. Discard events whose head is invalidation/withdrawal/unavailable or fails validation. Never filter invalid revisions before selecting the head; that would resurrect the revoked original.
3. Among remaining timestamped events, select newest source_ts; ties use provider sequence where available, otherwise observation_key with deterministic C collation. A correction to an old event cannot outrank a newer source event solely by its correction/receipt time.
4. Timestamp-less events cannot outrank timestamped events. A configured receipt-ordered feed may select the highest immutable receipt_ordinal only when it has no eligible timestamped head, and reports delayed/time provenance. No source timestamp is fabricated.
5. If none qualifies, pointer NULL. If the latest source event is withdrawn, an older distinct event may become the pointer; the read response explicitly says 'last valid observation', retains its original timestamp and computes freshness from that time. It never revives an earlier revision of the withdrawn event.
6. Public reads revalidate licensing, freshness, source activity and head eligibility at request time; pointer is not authorization. If pointed data is no longer public, return unavailable, not a hidden unlicensed fallback. License-aware alternate-source selection, if later approved, must be explicit. Public-history endpoints default to each event's head only; audit revision history is private. Return decimal values as strings, original currency/unit and correction provenance.

### 4.6 Worked correction and invalidation examples

Illustrative values only; not market data:
- Q1: USD / Iran free market / source A / instrument USD_IRR / bid / IRR / unit / Tehran venue. Q2 differs by ask; Q3 differs by IRT. Their quotation_ids are different.
- Event E under Q1 has key provider:event-42, source_ts 10:00, revision 0 = 1,000 IRR, recorded_at 10:01.
- At 10:05 provider corrects to 1,010 IRR. correct_observation(... expected_revision_no=0, command_key='correction-7', reason='provider corrected bid', provider_corrected_at=10:04, payload=...) inserts revision 1 referencing revision 0. E's source_ts remains 10:00. The correction time and recorded time are separate. Revision 0 still contains 1,000 permanently.
- Retry correction-7 returns revision 1 (after comparing payload). A concurrent different correction expecting 0 fails with a stale-head/conflict result. No second revision 1 can exist because of observation_revision_uq. An intentional further correction must expect 1 and creates 2.
- invalidate_observation(... expected_revision_no=1, command_key='invalid-8', reason='provider declared quote erroneous') inserts revision 2 with no amount, status unavailable, predecessor revision 1. The event is excluded. Q2/Q3 remain unchanged. Q1 points to an older **different** valid event with original freshness, or NULL.
- Provider withdrawal uses revision_kind withdrawal, the same append-only mechanics. Reinstatement, if justified and authorized, is revision 3 with a full value and reason, not deletion of revision 2.

### 4.7 Verification conclusions and acceptance tests (not executed)

The revised constraints resolve the design gaps: stable non-null quotation_id, stable event identity, timestamp-less retry identity, immutable predecessor chain, unique revisions and pointer-only current prices. They are proposed PostgreSQL guarantees, not proof of an installed backend.

Before implementation is accepted, execute database tests covering bid/ask/currency/unit/venue separation; canonical spec collisions/unknowns; nullable source times; same event retries; multiple same-time trades; gap/branch/cross-quotation predecessor rejection; simultaneous corrections; idempotent invalidation; root-value immutability; UPDATE/DELETE/TRUNCATE denial for anon/authenticated/service_role; invalidated-root non-resurrection; late corrections not outranking newer source events; unlicensed public reads; pointer rollback atomicity; decimal precision and PostgreSQL version compatibility.

Limitations: source identifiers can be reused or misleading (adapter validation required); no timestamp/event ID means cross-fetch dedupe cannot be guaranteed without losing real samples; canonicalization changes need a mapping/version migration; trusted DB owners can disable triggers or change grants (no database can prevent its own superuser); permanence applies within database operation and relies on backups for disaster recovery; deadlocks require whole-transaction retries using the same command identity; index sizing, performance and actual SQL bodies are still untested.

## 5. Vehicles
- **vehicle_makers**: id, name_fa, name_en, country FK.
- **vehicles**: id, maker_id FK, model_fa, model_en, `origin CHECK in ('domestic','assembled','imported')`, asset_id FK assets UNIQUE null. UNIQUE(maker_id, model_en).
- **vehicle_variants**: id, vehicle_id FK, trim, model_year smallint, `year_calendar CHECK in ('jalali','gregorian')`, gearbox CHECK, fuel CHECK, asset_id FK assets UNIQUE. UNIQUE(vehicle_id, trim, model_year, year_calendar).
- Factory price and new-car market price are price_observations joined through quotation_definitions with market types `car_factory` and `car_new_market` on the variant's asset.
- **vehicle_listings** (asking prices, never sales): id bigint PK, source_id FK, external_id text, variant_id FK, asking_price numeric, currency_id FK, mileage_km int CHECK >= 0 null, body_condition text null, city text null, listed_at timestamptz, retrieved_at, `price_type text not null default 'asking' CHECK = 'asking'`. UNIQUE(source_id, external_id, listed_at). Private (raw); stored only if the licence has may_store.
- **vehicle_valuations** (used-car estimates, append-only):
variant_id FK, model_year, mileage_band int4range null, body_condition text null, currency_id FK, unit_id FK,
estimate numeric not null, estimate_low, estimate_high, sample_count int not null CHECK > 0,
asking_min, asking_max, asking_median numeric not null, obs_from, obs_to timestamptz (CHECK obs_to >= obs_from),
calculated_at timestamptz not null, method_code text not null, method_version text not null,
`basis text not null default 'asking_prices' CHECK in ('asking_prices','transactions')`, status default 'estimated', quality jsonb.
CHECK asking_min <= asking_median <= asking_max. Use the canonical cohort_key uniqueness specified in section 14 to avoid NULL and range ambiguity.
Publicly the frontend label stays «ارزش تخمینی بر پایهٔ آگهی‌ها» with count and date range; `transactions` only if a licensed transaction source ever exists.

## 6. Crypto ranking
View/function `crypto_top(n int default 50)`: from current_prices where category crypto, market `crypto_global`, side `last`,
quote USD, market_cap not null and > 0, observation event has a valid latest revision, source timestamp AND market-cap timestamp within the approved freshness window (retrieval never refreshes stale source data), publicly displayable.
`row_number() over (order by market_cap desc, asset_id)` on one eligible observation per asset from a coherent provider snapshot. Missing, stale or invalid market cap → excluded from ranking
(the asset still has its own page with its status). If fewer than 50 qualify, the list is shorter and flagged
`incomplete`; it is never padded with stale or demo rows. Stablecoins and wrapped tokens are included unless the owner excludes them (open decision).

## 7. Ingestion
- **ingestion_jobs**: id, source_id FK, `status CHECK in ('queued','running','succeeded','partial','failed')`, started_at, finished_at, rows_received, rows_inserted, rows_duplicate, rows_conflict, lease_until, error_code. Index (source_id, started_at desc).
- **ingestion_logs**: id bigint, job_id FK, level CHECK, message text, detail jsonb (no secrets; adapters redact). Private.

## 8. Users and roles (phase later)
- **profiles**: user_id PK FK auth.users on delete cascade, display_name.
- **watchlists** (id, user_id, name) / **watchlist_items** (watchlist_id, asset_id, market_type_id) UNIQUE.
- **price_alerts**: id, user_id, asset_id, market_type_id, quote_currency_id, `direction CHECK in ('above','below')`, threshold numeric > 0, is_active.
- **user_roles**: id, user_id FK, `role app_role` (enum admin, editor), granted_by, granted_at. UNIQUE(user_id, role).
- **audit_log**: actor, action, table, row ref, at. Private, insert by triggers only.

## 9. Functions
- `has_role(_user_id uuid, _role app_role)` — sql, stable, security definer, `set search_path = public`; EXECUTE revoked from public/anon, granted to authenticated and service_role.
- `is_publicly_displayable(...)` — as above.
- `public_current_prices(category text)` / `public_price_history(asset_slug, market_code, from, to)` — security definer, read-only, bounded (max range 1 year, max 2,000 points), apply licence filter and display delay, resolve event heads before filtering terminal revisions, return attribution text.
- `crypto_top(n)`.
- `convert_amount(amount, from, to, at)` — returns amount and conversion_id; raises if no ratio.
- Triggers: immutability (quotation_definitions, observation_definitions, price_observations, valuations), revision-chain enforcement, current-pointer refresh, conflict capture, audit on user_roles and source_licenses, `updated_at`.

## 10. RLS / grants matrix
| table | anon | authenticated | admin (has_role) | service_role (server only) |
|---|---|---|---|---|
| currencies, units, countries, categories, market_types, assets (active) | SELECT | SELECT | ALL | ALL |
| price_sources | SELECT (code, name only via view) | same | ALL | ALL |
| source_licenses, scopes | none | none | protected audited functions only | least-privilege version/management operations |
| quotation_definitions, observation_definitions, price_observations, current_prices, vehicle_valuations | no table grant; read via public_* functions | same | protected read function only | validated function EXECUTE only; no direct price-table grants; pointer mutations only through trigger owner |
| conflicts, listings, ingestion_*, audit_log | none | none | protected summaries/flag functions only | least-privilege operations; no UPDATE/DELETE/TRUNCATE on immutable tables |
| profiles, watchlists, alerts | none | own rows (user_id = auth.uid()) | none | ALL |
| user_roles | none | SELECT own | via server function only | ALL |
Roles cannot be self-assigned: no INSERT/UPDATE policy on user_roles for authenticated; grants happen in a
server function that checks `has_role(caller,'admin')` and writes `audit_log`. The first admin is assigned only after an existing verified Auth account is confirmed by the owner; never create Auth users or hardcode an admin email in a migration. All has_role policies apply TO authenticated, never anon.
Service-role key lives only in server env (`client.server.ts`), never `VITE_*`.

## 11. Frontend consumption
`repository.ts` keeps its function names. Each becomes an async call to a `*.functions.ts` server function
(`getMarket`, `getAsset`, `getHistory`, `searchAssets`) that calls the public_* SQL functions and maps rows to the existing `Asset` / `PricePoint` types.
Route loaders call them through TanStack Query. `AssetStatus` grows to the six statuses (`live` → today's `ok` badge).
`getHistory` returns only stored observations; empty → «داده‌ای ثبت نشده». `IS_DEMO` becomes a server-reported mode: only in explicit demo mode
the server returns the demo set with `status:'demo'` and the existing demo banner. Demo and real rows are never mixed in one response.

## 12. Migration plan (each needs approval)
1. 001_reference — currencies (IRR, IRT display unit), currency_conversions, units, countries, categories, market_types, assets.
2. 002_roles_audit — app_role, user_roles, has_role, audit_log.
3. 003_sources_licenses — price_sources, source_licenses, scopes, is_publicly_displayable.
4. 004_prices — ingestion_jobs metadata, quotation_definitions, observation_definitions, price_observations revisions, conflicts, current_prices pointers, chain/immutability/current-refresh triggers and validated correction functions.
5. 005_vehicles — makers, vehicles, variants, listings, valuations.
6. 006_ingestion — jobs, logs.
7. 007_public_read — public_* functions, crypto_top, grants.
8. 008_user_features — profiles, watchlists, alerts (later).
Tests per migration: anon cannot write any table; UPDATE/DELETE on history fails for every role; duplicate batch inserts 0 rows; older observation does not replace current; unlicensed source invisible publicly; self-granting a role fails.

## 13. Risks
- No licensed providers yet; the actual rights of any candidate source must be verified.
- Toman/Rial labelling errors at provider boundaries; adapters must declare currency explicitly.
- Inferred timestamps reduce accuracy; capped at `delayed`.
- History table growth: measure workload and retention first; partitioning changes unique-key enforcement and requires separate design approval.
- Public read functions need bounded queries, capped pagination and an approved hosting-level abuse-protection strategy; none is configured by this schema draft.
- Jalali vs Gregorian model years for imported cars.
- Asking-price estimates may be biased and are not transaction valuations; methodology needs owner sign-off.

## 14. Additional integrity rules (part of the revised draft)

- Currency tokens use internal UUID identifiers; crypto symbols are not currency codes. No fake ISO values. Toman internal code is `IRT`, iso_4217 NULL. Never infer currency from numeric magnitude. Conversion rows are immutable versions, with non-overlapping validity intervals per ordered currency pair (GiST exclusion with btree_gist). A normalization stores conversion_id, normalized_unit_id, factor and rounding method; original price/currency/unit are never changed. Variable FX conversions require an explicit recorded FX observation FK, not the fixed-ratio table.
- Optional normalized values must appear together. Reject PostgreSQL numeric NaN/infinity; monetary values must be positive and finite. Amounts stay decimal strings through JSON until an explicit, bounds-checked display/chart conversion. CHECK and composite FKs ensure categories and market types match and replacement corrections remain in the same quotation stream.
- `price_sources` adds fresh_seconds integer > 0, stale_seconds integer > fresh_seconds. Revision payloads hold market-cap amount/currency/time and coherent snapshot key; quotation dimensions live ONLY on immutable quotation_definitions. Stale or timestamp-less caps never rank. If fewer than 50 assets qualify, return an incomplete list without stale/demo padding.
- A current price is a pointer, not a second authoritative financial record. Recompute availability/freshness/licensing on every read. Atomic ingestion appends event revisions and updates the pointer together; section 4 governs selection and terminal-event handling.
- Production history remains named `price_observations` in this draft (the price_history entity); do not create a duplicate history table. Every history FK uses ON DELETE RESTRICT; no cascade from deleting an asset, source or user may erase prices. Soft-deactivate reference rows.
- Section 4 defines immutable quotation/event/revision tables, role grants and mutation triggers. Invalidation, withdrawal and reinstatement are revisions, NOT a second flag table. All history FKs use RESTRICT and no deletion cascades.
- Licence public gating uses current licence validity AND the observation's applicable licence/contract version, applicable category/market scope, display delay, attribution and historical-display rights. Revision payloads retain license_id FK source_licenses; source_licenses adds allow_historical_display boolean DEFAULT false, retained_display_until timestamptz NULL, derived_data_display_allowed boolean DEFAULT false. Versions are retained; revocation is audited. Cache TTL is capped by licence expiry; revoke/purge caches on suspension or revocation. Never serve stale cached unlicensed data. Redistribution rights are distinct from public display, and downloads/exports require their own gate.
- A valuation cannot evade source licensing: add `vehicle_valuation_inputs(valuation_id uuid FK vehicle_valuations, listing_id bigint FK vehicle_listings, PRIMARY KEY(valuation_id,listing_id))`. All contributing sources need permission for derived public display; deduplicate listings before sample_count. Asking statistics may be NULL only when the basis is not asking_prices; unsupported transaction basis is prohibited at first release. Add uuid PK to vehicle_valuations, complete model-year calendar, method_code, method_version and cohort_key text NOT NULL (canonical hash of variant/year/mileage/body/location/window). UNIQUE(variant_id,cohort_key,method_code,method_version,calculated_at). No silent median or range when samples are absent. Sample_count counts distinct accepted listings; statistical currency is uniform after recorded conversions, not a blend of Rial/Toman.
- `vehicle_listings` is append-only observation storage: listing_ts may be NULL, observation_key stable, revision_no integer >= 0, UNIQUE(source_id,external_id,observation_key,revision_no). Internal uuid identifiers for variants link to assets; display years follow year_calendar and are never converted silently. Origin applies per variant if a model family has both local and imported versions.
- Append-only valuations and public market reads use dedicated non-login function-owner roles with minimum SELECT grants, not the database owner or broad service_role. SECURITY DEFINER functions have fixed search_path, schema-qualified names, no dynamic SQL, bounded inputs and explicit licence predicates. Revoke EXECUTE FROM PUBLIC on every function first; grant only approved public read functions to anon/authenticated. Internal/admin functions are never executable by anon. RLS is defence in depth; function owners bypassing RLS must still apply licensing in the query.
- No direct authenticated admin writes to price tables, roles or licences. Admin functions derive actor from verified auth.uid(), enforce has_role, and audit; they never trust a client-supplied actor. Admins get no raw log bodies through the public Data API. Sensitive ingestion logs remain server-only; expose allowlisted summaries only through protected admin functions. RLS on watchlist_items checks ownership through the parent watchlist; users cannot insert an item under someone else's watchlist.
- Grant order for EVERY future public table: CREATE TABLE → least-privilege GRANTs → ENABLE RLS → policies. Market raw tables have no anon/authenticated grants (also protects private columns). Public reference tables have SELECT grants + active-row policies; role table authenticated SELECT only with self-row policy. Authenticated own-data tables get only the operations their policies permit. Service_role gets validated function EXECUTE only for price writes, with no direct price-table grants; current pointer UPDATE is reserved to the dedicated trigger owner. Identity sequences require USAGE only for authorized insertion roles.
- Index every querying FK: license scopes(source/category/market), revision/event indexes from section 4, valuations(variant_id,calculated_at DESC), valuation_inputs(listing_id), watchlists(user_id), alerts(user_id,is_active), roles(user_id,role), listings(variant_id,retrieved_at DESC). price_conflicts uses the private schema from section 4; store allowlisted normalized incoming fields only. ingestion_logs gets bigint identity PK, job_id FK, level CHECK('debug','info','warning','error'), occurred_at timestamptz, code text, redacted_message text and redacted_detail jsonb; INDEX(job_id,occurred_at).
- Optional user tables are deferred, including profiles: no account implementation until profile needs and signup settings are separately confirmed. Auth users live in managed auth.users; no public users table duplicates them.
- Frontend compatibility is structural, not zero-touch: the existing synchronous callers need planned loaders/query hooks; six status labels and additional currency/unit metadata need later minimal changes, without redesign. Each UI market row maps an asset + quote stream to a stable public id, so free/official USD remain separate. Explicit demo mode preserves generated demo charts with labels; real mode returns only recorded history, and never silently falls back to demo on an outage. Real missing/error/unavailable states remain visible.
- Proposed test cases (not run, no database exists for these tests in this task): distinct side/currency/unit/venue → separate quotes; retry same frozen fetch → zero duplicate rows; same-time correction → extra history revision; late data → no current regression; UPDATE/DELETE/TRUNCATE fail; revoked licence and derived-data licence exclusions; stale market-cap exclusion; IRT 123.45 → IRR 1234.5 with conversion id; no conversion when not requested; cross-owner watchlist insert denied; role self-assignment denied.

### Migration ordering refinement
Create ingestion_jobs metadata before revision FKs in 004_prices; define immutable quotations, then event identities, then revisions, then pointers and functions. Define vehicle_valuations before vehicle_valuation_inputs. Every table includes its own least-privilege grants/RLS before exposure. No provider prices, accounts, schedules or ingestion execution are authorized by schema approval alone.
