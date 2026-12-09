# BegoChand — Phase 2 architecture and schema review

## Scope and approval boundary
Planning only. Keep the existing Persian frontend, routes, layout, brand, navigation and working features. No migrations, provider requests, market price imports, schedules, account pages or admin screens are authorised yet.

The revised draft is `docs/backend-schema-v4.md`, including its additional integrity rules and migration-order refinement. It supersedes conflicting details below. The older external v3 report and diagrams are not bundled in this repository. No database changes are authorized; explicit owner approval is still required.

## Architecture to approve
- Existing browser → TanStack server read functions → bounded, licensed PostgreSQL read RPCs → Supabase data. No browser calls to provider APIs.
- Independent server-only provider adapters behind one durable ingestion orchestrator. Atomic writes, idempotency, original-price preservation, approved unit/currency normalisation, quotas, leases/fencing, retries and circuit breakers.
- Use signed provider webhooks when supported. Otherwise an approved external scheduler calls the signed ingestion endpoint. SQL-only pg_cron for genuine database maintenance; no pg_cron/pg_net HTTP callback SQL in this externally connected project.
- Current quotes, append-only licensed history, provider-specific daily rollups, coherent crypto ranking snapshots, car cohorts and four distinct vehicle price meanings.
- Compute freshness from source timestamps when reading; retrieval does not make an old quote fresh. Keep demo dataset, price nature and data freshness independent.

## Relational model to approve
The detailed report specifies PostgreSQL types, nullability, PKs/FKs, unique constraints, indexes and deletion rules for **30 tables**:

| Domain | Tables |
|---|---|
| Reference | countries, currencies, country_currencies, measurement_units, asset_categories, market_types |
| Providers/licensing | price_sources, source_licenses, price_source_settings, asset_source_mappings |
| Instruments/series | assets, asset_markets |
| Price observations | current_prices, price_history, price_history_daily |
| Vehicles | vehicles, vehicle_variants, vehicle_quote_profiles, vehicle_price_records, vehicle_listings |
| Ranking | ranking_snapshots, market_rankings |
| Operations | ingestion_jobs, ingestion_logs |
| Accounts | profiles, user_roles, watchlists, watchlist_items, price_alerts, alert_deliveries |

`users` maps to existing Supabase auth.users plus public.profiles, avoiding duplicate authentication records. `admin_roles` maps to protected public.user_roles, never profile fields.

Additional tables represent required many-to-many links, precise quote/vehicle identity, private source settings, stable ranking snapshots and a future reliable notification outbox. They can be implemented incrementally; account/alert tables are not prerequisites for public prices.

### Core price rules
- One asset can have multiple quote series: free, official and requested Iran exchange-centre rates remain separate. Source and Persian label must be supplied before the third market appears publicly.
- Every observation carries provider, licence, original price/unit/currency/quantity, normalised amount, timestamps, status and quality. The series supplies exact asset and market identity.
- Five statuses: live, delayed, stale, unavailable, estimated. Estimated/advertised/official/market nature persists independently of age. Demonstrations never enter production reads or history.
- Iranian values stored as IRR; display in toman. A 100-JPY quote preserves its quantity; world metals use actual physical units and approved purity conventions.
- Used-car estimates require ranges, samples and periods; asking prices are not transactions. New/factory/estimated/asking observations are separately attributed.
- Crypto membership/ranking comes from a complete coherent provider snapshot, rank 1–50 from market capitalisation. Never fabricate missing caps/assets or publish English-name fallbacks.
- History remains empty where data or storage/display rights do not exist; do not generate filler trends. Current-only licensed feeds are supported without unlicensed historical storage.

## Security to approve
Explicit grants and RLS on all tables. Public visitors read approved reference metadata and bounded licence-checked RPCs, never raw private price/config/log/listing tables. Owner-only private lists/alerts, no client-side roles. Verify an admin's database role before loading the privileged client. Provider and service keys remain server secrets; signed callback routes verify their callers and reject replay/oversized input. Bound public reads at the database boundary; choose real abuse protection before launch. Backup/PITR entitlements and a separate test/staging database must be verified.

## Existing frontend integration (later approved work)
Keep repository.ts as the single UI data seam. Add async server wrappers/query snapshots and explicit DTO mapping; then add loaders/data bindings without redesign. Preserve public slug URLs, URL filters/sort/ranges and 25/show-all crypto display. Fetch table trends in batches. Guard missing default assets/quotes, expand delayed/timestamp/provenance metadata, and never fall back from failed production feeds to demo prices. No frontend code changes now.

## Testable implementation sequence
1. Approved empty reference schema and roles: FK/UQ, grants/RLS, signup and source-enable checks.
2. Price storage and atomic transaction: duplicate/correction/precision/backfill tests in isolated test storage.
3. Public read contract: safe bounds/licences, zero-row and five-status tests, unit conversion, stable top-50 tests.
4. Durable ingestion framework: mocked adapters; signature/replay, race, lease, quotas, 429, timeout and crash recovery.
5. First licensed crypto feed: provider permission/reachability and Persian asset review; complete 50-row snapshot.
6. Other licensed feeds: each currency market, Iranian/global metals and vehicle meanings independently tested.
7. Repository/route cutover: existing routing/market regression tests and visitor readback on mobile/desktop, both themes and real outage states.
8. Operational hardening: monitoring, approved SQL-only maintenance/retention, restore rehearsal, abuse/load checks; admin screens require separate scope approval.
9. Optional accounts/alerts: selected email/password sign-in, owner isolation and actual authenticated save/readback; durable crossing/outbox retry tests. New UI/delivery costs require separate approval.

Each detailed phase in the attached report includes objective, database changes, functions, security, tests and completion criteria. No prices are inserted as part of planning, and implementation must not place test prices into the connected production database.

## Open decisions
Providers and contractual rights; exact exchange-centre market definition/label; source timestamp/unit/quote-side conventions; freshness and update windows; fallback priorities; car estimate methodology/cohorts; scheduler and costs; retention/budget; separate test environment and backup recovery targets; public rate-limit protection. Email-and-password sign-in is selected for future Supabase Auth accounts, not implemented. Email verification/reset, password policy and delivery setup will be reviewed before account launch. Alert delivery remains a later choice, not a blocker for reviewing the public-price architecture.

Approval of this architecture is not permission to invent providers, spend money, publish new screens or import demo prices. Implementation begins only after your architecture/schema approval, with unresolved dependencies held.
