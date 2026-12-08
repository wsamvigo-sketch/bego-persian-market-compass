# BegoChand — Database schema v4 (planning, NOT applied)

Status: draft for owner approval. No tables, migrations, Cloud, data or providers exist yet.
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
  UNIQUE (category_key, symbol) for crypto/currency; index (category_key, is_active).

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
CHECK: may_display_public → may_store → may_fetch; may_redistribute → may_display_public.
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
| price_original | numeric(38,12) not null CHECK > 0 | |
| normalized_price | numeric(38,12) null | |
| normalized_currency_id | FK currencies null | CHECK both null or both set |
| conversion_id | FK currency_conversions null | required when normalized currency ≠ quote currency |
| market_cap, volume_24h | numeric(38,2) null CHECK >= 0 | crypto |
| source_ts | timestamptz null | |
| source_ts_missing | boolean GENERATED (source_ts is null) | |
| observed_bucket | timestamptz not null | = source_ts, or retrieval time truncated to the job's interval when missing |
| retrieved_at | timestamptz not null | |
| status | text CHECK in ('live','delayed','stale','unavailable','estimated','demo') | |
| quality | jsonb not null default '{}' | |
| payload_hash | bytea not null | sha256 of the normalized quote |
| ingestion_job_id | FK ingestion_jobs null | |
| supersedes_id | FK price_observations null | correction chain |
| is_demo | boolean GENERATED (status = 'demo') | |

**Uniqueness (idempotency):** `UNIQUE (asset_id, market_type_id, source_id, quote_currency_id, unit_id, side, observed_bucket)`.
Ingestion inserts `ON CONFLICT DO NOTHING`; a re-run of the same batch is a no-op. If the same key arrives with a
different `payload_hash`, it is **not** overwritten: it goes to `price_conflicts` and the job is flagged.
**Missing source timestamp:** `observed_bucket` = retrieval time floored to the source's polling interval, `quality.ts_inferred=true`,
and the public status is capped at `delayed`. Two polls in the same bucket dedupe; the next bucket is a new row.
Indexes: (asset_id, market_type_id, observed_bucket desc); (source_id, retrieved_at desc); BRIN(observed_bucket).
Demo rows are never written to this table in production (CHECK status <> 'demo' via a setting-controlled trigger); demo stays in `demo-data.ts`.

### price_corrections / invalidations (no rewrite)
- **price_observation_flags**: id PK, observation_id FK, `kind CHECK in ('invalid','corrected','outlier')`, reason text not null, replacement_id FK price_observations null, flagged_by uuid, flagged_at. UNIQUE(observation_id, kind).
A correction inserts a new observation (`supersedes_id` = old) plus a flag. Public reads skip flagged-invalid or superseded rows. The original row stays.

### price_conflicts
observation_key columns + existing_id FK + incoming payload jsonb + detected_at. Private.

### current_prices (derived, one row per quote)
PK `(asset_id, market_type_id, source_id, quote_currency_id, unit_id, side)`; `observation_id FK not null`; `source_ts`, `observed_bucket`, `price_original`, `status`, `updated_at`.
Maintained only by trigger `trg_observation_to_current` (AFTER INSERT on price_observations): upsert only when `NEW.observed_bucket > current.observed_bucket`, so an older or late row never replaces a newer one. Different currencies, units, sides, markets or sources are different PKs and cannot overwrite each other.
Status freshness is computed at read time from `market_types` / source freshness windows (`fresh_seconds`, `stale_seconds` on price_sources): live → delayed → stale.

### Immutability
- Trigger `trg_price_observations_immutable` BEFORE UPDATE OR DELETE → `raise exception` (bypassable only by the `price_maintenance` role for approved retention jobs, logged to `audit_log`).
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
CHECK asking_min <= asking_median <= asking_max. UNIQUE(variant_id, mileage_band, body_condition, method_version, obs_to).
Publicly the frontend label stays «ارزش تخمینی بر پایهٔ آگهی‌ها» with count and date range; `transactions` only if a licensed transaction source ever exists.

## 6. Crypto ranking
View/function `crypto_top(n int default 50)`: from current_prices where category crypto, market `crypto_global`, side `last`,
quote USD, market_cap not null and > 0, observation not flagged, `retrieved_at >= now() - fresh window`, publicly displayable.
`rank() over (order by market_cap desc, asset_id)`. Missing, stale or invalid market cap → excluded from ranking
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
| source_licenses, scopes | none | none | SELECT/INSERT/UPDATE | ALL |
| price_observations, current_prices, vehicle_valuations | no table grant; read via public_* functions | same | SELECT | INSERT, SELECT |
| flags, conflicts, listings, ingestion_*, audit_log | none | none | SELECT (+INSERT flags) | ALL except UPDATE/DELETE on append-only |
| profiles, watchlists, alerts | none | own rows (user_id = auth.uid()) | none | ALL |
| user_roles | none | SELECT own | via server function only | ALL |
Roles cannot be self-assigned: no INSERT/UPDATE policy on user_roles for authenticated; grants happen in a
server function that checks `has_role(caller,'admin')` and writes `audit_log`. The first admin is seeded by migration from an email the owner gives.
Service-role key lives only in server env (`client.server.ts`), never `VITE_*`.

## 11. Frontend consumption
`repository.ts` keeps its function names. Each becomes an async call to a `*.functions.ts` server function
(`getMarket`, `getAsset`, `getHistory`, `searchAssets`) that calls the public_* SQL functions and maps rows to the existing `Asset` / `PricePoint` types.
Route loaders call them through TanStack Query. `AssetStatus` grows to the six statuses (`live` → today's `ok` badge).
`getHistory` returns only stored observations; empty → «داده‌ای ثبت نشده». `IS_DEMO` becomes a server-reported mode: if the database has no licensed data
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
- No licensed providers yet; Iranian free-market sources rarely grant redistribution.
- Toman/Rial labelling errors at provider boundaries; adapters must declare currency explicitly.
- Inferred timestamps reduce accuracy; capped at `delayed`.
- History table growth: partition by month once > ~10M rows.
- Public read functions need load protection; no backend rate-limit primitive exists.
- Jalali vs Gregorian model years for imported cars.
- Used-car estimates from asking prices are biased upward; methodology needs owner sign-off.
