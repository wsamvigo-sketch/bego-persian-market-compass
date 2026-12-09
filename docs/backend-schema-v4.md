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

## 4. Prices

### price_observations (append-only history)
| column | type | notes |
|---|---|---|
| id | bigint identity PK | |
| asset_id | FK assets not null | |
| market_type_id | FK market_types not null | |
| source_id | FK price_sources not null | |
| quote_currency_id | FK currencies not null | original currency |
| unit_id | FK units not null | |
| side | text CHECK in ('mid','buy','sell','last') not null | buy and sell are separate quotes |
| price_original | numeric(38,12) null | positive and finite if carrying a price; NULL allowed for unavailable |
| normalized_price | numeric(38,12) null | |
| normalized_currency_id | FK currencies null | CHECK both null or both set |
| conversion_id | FK currency_conversions null | required when normalized currency ≠ quote currency |
| market_cap, volume_24h | numeric(38,2) null CHECK >= 0 | crypto |
| source_ts | timestamptz null | |
| source_ts_missing | boolean GENERATED (source_ts is null) | |
| observation_key | text not null | stable provider event id or frozen fetch id + item id; never a rounded clock bucket |
| revision_no | integer not null default 0 CHECK >= 0 | explicit approved corrections only |
| retrieved_at | timestamptz not null | |
| status | text CHECK in ('live','delayed','stale','unavailable','estimated','demo') | |
| quality | jsonb not null default '{}' | |
| payload_hash | bytea not null | sha256 of the normalized quote |
| ingestion_job_id | FK ingestion_jobs null | |
| supersedes_id | FK price_observations null | correction chain |
| is_demo | boolean GENERATED (status = 'demo') | |

**Uniqueness (idempotency):** `UNIQUE (asset_id, market_type_id, source_id, quote_currency_id, unit_id, side, observation_key, revision_no)`.
For timestamped snapshot providers lacking event IDs, observation_key is the exact UTC source timestamp plus provider instrument/venue/quote qualifier. A partial UNIQUE on those quote dimensions + source_ts + revision_no prevents alternate keys duplicating timestamped observations. Providers with multiple legitimate events at one timestamp require their event id in that partial key.
Ingestion inserts `ON CONFLICT DO NOTHING`; a re-run of the same batch is a no-op. If the same key arrives with a
different `payload_hash`, it is **not** overwritten: it goes to `price_conflicts` and the job is flagged.
**Missing source timestamp:** retain source_ts = NULL. The frozen ingestion batch id plus provider item id is reused on retries; a genuinely new fetch is a new observation. Record timestamp provenance and quality.ts_inferred=true. Never round timestamps to deduplicate: that can collapse differing prices. Missing source time cannot be labelled live; use delayed or unavailable according to the approved adapter policy. Same timestamp/key plus differing payload is a conflict, not a silent update.
Indexes: (asset_id, market_type_id, source_ts desc, retrieved_at desc); (source_id, retrieved_at desc); BRIN(retrieved_at).
Production history forbids demo rows with a fixed CHECK (status <> 'demo'); the six-status response contract still supports demo mode, which stays isolated in `demo-data.ts`. An unavailable observation may have NULL price_original; CHECK requires positive, finite amounts for statuses carrying a price.

### price_corrections / invalidations (no rewrite)
- **price_observation_flags**: id PK, observation_id FK, `kind CHECK in ('invalid','corrected','outlier','reinstated')`, reason text not null, replacement_id FK price_observations null, flagged_by uuid, flagged_at. No uniqueness by kind: multiple sequential flags and reversals are events. UNIQUE(observation_id, event_key) makes retries idempotent.
A correction atomically inserts the same observation_key with revision_no + 1 (`supersedes_id` = old) plus an append-only correction flag. A unique supersedes_id prevents branching corrections. A lock on the quote stream serializes revisions. Public reads skip flagged-invalid or superseded rows. The original row stays.

### price_conflicts
observation_key columns + existing_id FK + incoming payload jsonb + detected_at. Private.

### current_prices (derived, one row per quote)
PK `(asset_id, market_type_id, source_id, quote_currency_id, unit_id, side)`; `observation_id FK not null`; Only store observation_id and updated_at alongside the quote PK; values and timestamps come from the referenced observation. A composite FK verifies that observation_id belongs to exactly those quote dimensions.
Maintained only by trigger `trg_observation_to_current` (AFTER INSERT on price_observations): compare trusted source_ts (not retrieval time), then revision_no within the same event. Corrections at the same timestamp replace the pointer, not the history. Missing-time events never replace timestamped events in the same stream automatically; they use an explicitly separated series/adapter policy. Late/backfill rows stay in history without replacing a newer pointer. Invalidating the current row atomically reselects the newest eligible observation or leaves the stream unavailable. Different currencies, units, sides, markets or sources are different PKs and cannot overwrite each other.
Status freshness is computed at read time from `market_types` / source freshness windows (`fresh_seconds`, `stale_seconds` on price_sources): live → delayed → stale.

### Immutability
- Trigger `trg_price_observations_immutable` BEFORE UPDATE OR DELETE → `raise exception` for all application roles, including service_role. No maintenance bypass is implemented or authorized. Database owners can technically disable triggers; owner-level changes require separate approval and external audit.
- `REVOKE UPDATE, DELETE, TRUNCATE ON price_observations FROM anon, authenticated, service_role`; `GRANT INSERT, SELECT TO service_role` only. No INSERT/UPDATE/DELETE policy for anon or authenticated, and no grant either.
- Same rules for `price_observation_flags` and `vehicle_valuations` (append-only).

## 5. Vehicles
- **vehicle_makers**: id, name_fa, name_en, country FK.
- **vehicles**: id, maker_id FK, model_fa, model_en, `origin CHECK in ('domestic','assembled','imported')`, asset_id FK assets UNIQUE null. UNIQUE(maker_id, model_en).
- **vehicle_variants**: id, vehicle_id FK, trim, model_year smallint, `year_calendar CHECK in ('jalali','gregorian')`, gearbox CHECK, fuel CHECK, asset_id FK assets UNIQUE. UNIQUE(vehicle_id, trim, model_year, year_calendar).
- Factory price and new-car market price are price_observations with market types `car_factory` and `car_new_market` on the variant's asset.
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
quote USD, market_cap not null and > 0, observation not flagged, source timestamp AND market-cap timestamp within the approved freshness window (retrieval never refreshes stale source data), publicly displayable.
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
- `public_current_prices(category text)` / `public_price_history(asset_slug, market_code, from, to)` — security definer, read-only, bounded (max range 1 year, max 2,000 points), apply licence filter and display delay, exclude flagged/superseded, return attribution text.
- `crypto_top(n)`.
- `convert_amount(amount, from, to, at)` — returns amount and conversion_id; raises if no ratio.
- Triggers: immutability (price_observations, flags, valuations), current-price upsert, conflict capture, audit on user_roles and source_licenses, `updated_at`.

## 10. RLS / grants matrix
| table | anon | authenticated | admin (has_role) | service_role (server only) |
|---|---|---|---|---|
| currencies, units, countries, categories, market_types, assets (active) | SELECT | SELECT | ALL | ALL |
| price_sources | SELECT (code, name only via view) | same | ALL | ALL |
| source_licenses, scopes | none | none | protected audited functions only | least-privilege version/management operations |
| price_observations, current_prices, vehicle_valuations | no table grant; read via public_* functions | same | protected read function only | INSERT/SELECT on immutable tables; pointer mutations only through trigger owner |
| flags, conflicts, listings, ingestion_*, audit_log | none | none | protected summaries/flag functions only | least-privilege operations; no UPDATE/DELETE/TRUNCATE on immutable tables |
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
4. 004_prices — price_observations, flags, conflicts, current_prices, immutability and upsert triggers.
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
- `price_sources` adds fresh_seconds integer > 0, stale_seconds integer > fresh_seconds. `price_observations` adds market_cap_currency_id FK currencies, market_cap_source_ts timestamptz NULL, provider_snapshot_key text NULL, provider_instrument_key text NOT NULL, venue_key text NOT NULL DEFAULT '', quote_qualifier text NOT NULL DEFAULT ''. These qualifier columns participate in both unique quotation keys and current-price PK; they distinguish venues/tenors/other provider quote types. Stale or timestamp-less caps never rank. If a coherent snapshot lacks 50 eligible assets, return fewer with an incomplete flag, not stale padding or blended snapshots. Source selection is explicit and versioned, not arbitrary minimum-price selection.
- A current price is a pointer, not a second authoritative financial record. Recompute availability/freshness on every read. Atomic ingestion inserts observations, flags, conflicts and current pointers together. Separate fetch-batch idempotency from content hashes. Hashes contain only allowlisted normalized fields, never provider secrets or raw credentials.
- Production history remains named `price_observations` in this draft (the price_history entity); do not create a duplicate history table. Every history FK uses ON DELETE RESTRICT; no cascade from deleting an asset, source or user may erase prices. Soft-deactivate reference rows.
- Immutable tables revoke UPDATE, DELETE and TRUNCATE from PUBLIC, anon, authenticated and service_role, and revoke sequence permissions unless needed for INSERT. BEFORE UPDATE/DELETE and BEFORE TRUNCATE triggers reject application mutations. No owner-executable maintenance escape hatch in the app. Flags themselves are append-only events; a later reversal flag can reinstate a row without deleting an invalidation. Public queries resolve the latest flag event deterministically.
- Licence public gating uses current licence validity AND the observation's applicable licence/contract version, applicable category/market scope, display delay, attribution and historical-display rights. Add price_observations.license_id FK source_licenses; source_licenses adds allow_historical_display boolean DEFAULT false, retained_display_until timestamptz NULL, derived_data_display_allowed boolean DEFAULT false. Versions are retained; revocation is audited. Cache TTL is capped by licence expiry; revoke/purge caches on suspension or revocation. Never serve stale cached unlicensed data. Redistribution rights are distinct from public display, and downloads/exports require their own gate.
- A valuation cannot evade source licensing: add `vehicle_valuation_inputs(valuation_id uuid FK vehicle_valuations, listing_id bigint FK vehicle_listings, PRIMARY KEY(valuation_id,listing_id))`. All contributing sources need permission for derived public display; deduplicate listings before sample_count. Asking statistics may be NULL only when the basis is not asking_prices; unsupported transaction basis is prohibited at first release. Add uuid PK to vehicle_valuations, complete model-year calendar, method_code, method_version and cohort_key text NOT NULL (canonical hash of variant/year/mileage/body/location/window). UNIQUE(variant_id,cohort_key,method_code,method_version,calculated_at). No silent median or range when samples are absent. Sample_count counts distinct accepted listings; statistical currency is uniform after recorded conversions, not a blend of Rial/Toman.
- `vehicle_listings` is append-only observation storage: listing_ts may be NULL, observation_key stable, revision_no integer >= 0, UNIQUE(source_id,external_id,observation_key,revision_no). Internal uuid identifiers for variants link to assets; display years follow year_calendar and are never converted silently. Origin applies per variant if a model family has both local and imported versions.
- Append-only valuations and public market reads use dedicated non-login function-owner roles with minimum SELECT grants, not the database owner or broad service_role. SECURITY DEFINER functions have fixed search_path, schema-qualified names, no dynamic SQL, bounded inputs and explicit licence predicates. Revoke EXECUTE FROM PUBLIC on every function first; grant only approved public read functions to anon/authenticated. Internal/admin functions are never executable by anon. RLS is defence in depth; function owners bypassing RLS must still apply licensing in the query.
- No direct authenticated admin writes to price tables, roles or licences. Admin functions derive actor from verified auth.uid(), enforce has_role, and audit; they never trust a client-supplied actor. Admins get no raw log bodies through the public Data API. Sensitive ingestion logs remain server-only; expose allowlisted summaries only through protected admin functions. RLS on watchlist_items checks ownership through the parent watchlist; users cannot insert an item under someone else's watchlist.
- Grant order for EVERY future public table: CREATE TABLE → least-privilege GRANTs → ENABLE RLS → policies. Market raw tables have no anon/authenticated grants (also protects private columns). Public reference tables have SELECT grants + active-row policies; role table authenticated SELECT only with self-row policy. Authenticated own-data tables get only the operations their policies permit. Service_role grants for history are INSERT/SELECT, not ALL; current pointer UPDATE is reserved to the dedicated trigger owner. Identity sequences require USAGE only for authorized insertion roles.
- Index every querying FK: license scopes(source/category/market), flags(observation_id,flagged_at DESC,id DESC), valuations(variant_id,calculated_at DESC), valuation_inputs(listing_id), watchlists(user_id), alerts(user_id,is_active), roles(user_id,role), listings(variant_id,retrieved_at DESC). price_conflicts gets bigint identity PK and UNIQUE(existing_id,incoming_payload_hash); store allowlisted normalized incoming fields only. ingestion_logs gets bigint identity PK, job_id FK, level CHECK('debug','info','warning','error'), occurred_at timestamptz, code text, redacted_message text and redacted_detail jsonb; INDEX(job_id,occurred_at).
- Optional user tables are deferred, including profiles: no account implementation until profile needs and signup settings are separately confirmed. Auth users live in managed auth.users; no public users table duplicates them.
- Frontend compatibility is structural, not zero-touch: the existing synchronous callers need planned loaders/query hooks; six status labels and additional currency/unit metadata need later minimal changes, without redesign. Each UI market row maps an asset + quote stream to a stable public id, so free/official USD remain separate. Explicit demo mode preserves generated demo charts with labels; real mode returns only recorded history, and never silently falls back to demo on an outage. Real missing/error/unavailable states remain visible.
- Proposed test cases (not run, no database exists for these tests in this task): distinct side/currency/unit/venue → separate quotes; retry same frozen fetch → zero duplicate rows; same-time correction → extra history revision; late data → no current regression; UPDATE/DELETE/TRUNCATE fail; revoked licence and derived-data licence exclusions; stale market-cap exclusion; IRT 123.45 → IRR 1234.5 with conversion id; no conversion when not requested; cross-owner watchlist insert denied; role self-assignment denied.

### Migration ordering refinement
Split ingestion metadata from ingestion execution: create ingestion_jobs before price_observations references it (within 004_prices), then add logs in 006_ingestion. Define vehicle_valuations before vehicle_valuation_inputs; public read functions follow all underlying tables. Each migration includes grants/RLS/triggers for its own tables, never a temporarily unprotected interval. No provider seed prices, signup accounts, schedules, or live ingestion are authorized by approving schema alone.
