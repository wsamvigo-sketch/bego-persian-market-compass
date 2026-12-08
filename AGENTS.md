<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- UI reads market data only through `src/lib/market/repository.ts`; nothing else imports `demo-data.ts`. Why: real server-side data replaces the demo module at one seam.
- Routes have no loaders while data is in-module demo data; add loaders + server functions when real data arrives. Why: loaders must fetch asynchronously, never return static module data.
- Filters, sort, tabs, ranges and selected assets live in URL search params, parsed by hand-written `validateSearch` functions that omit unset keys. Why: shareable state under `exactOptionalPropertyTypes`.
- All numbers, percentages and dates shown to users go through `src/lib/format.ts` (Persian digits, Tehran time, Persian calendar). Why: one consistent Persian number format.
- Layout uses logical Tailwind classes (`ps-`, `pe-`, `ms-`, `start-`, `end-`, `text-start`); charts sit in a `dir="ltr"` wrapper. Why: the whole app is RTL.
- Theme is the `dark` class on `<html>`, set before paint by the inline script in `__root.tsx` and toggled without React state. Why: no flash and no hydration mismatch.
- Colours come from tokens in `src/styles.css` (brand, `positive`/`negative`, `cat-*`, `hero`, `chart-*`); no hard-coded colour utilities in components. Why: both themes stay correct.
- Shared market UI primitives live in `src/components/market/bits.tsx`; calculator maths in `src/lib/calculators.ts` with tests in `src/test/`. Why: reuse across pages and testable rules.
- Every asset carries a `priceKind` (`PRICE_KINDS` in `src/lib/market/types.ts`) and a `source`; tables and pages never merge different kinds into one unlabelled list. Why: official and free-market rates are different markets. Add a new rate category or source name only when the user supplies it.
- Trims and model years of one car share `vehicle.model` and are listed by `getVehicleVariants()`; ranked lists (`listSize`) are ordered by `rankAssets()`. Why: comparison and ranking stay in the repository seam.
- Vehicle data lives in `asset.vehicle`; the headline price is the new-car market price or the used-car estimate, and asking prices stay in `vehicle.listing`. Why: an asking price is never shown as a confirmed sale price.
- One-line asset descriptors come from `assetSubtitle()` and freshness from `StatusBadge` in `bits.tsx`. Why: the same labels in search, tables and detail pages.

- **Env files.** `.env*` stays untracked (except `.env.example`, names only). Why: the imported repo had `.env` committed.
- **Import origin.** Code imported from github.com/AmirHoseinVpn/iran-market-mosaic (main); its `.lovable/project.json` and `.env` were not copied. Why: keep this project's platform metadata and avoid pointing at an inaccessible old backend.
