# Iran Market Mosaic

BegoChand — Phase 1: Premium Persian Fintech UI Design



Act as a senior fintech product designer, UX architect, and expert React frontend developer.



We are building a professional Iranian market-price platform called:



Brand: بگوچند

English brand: BegoChand

Domain: begoochand.ir

Tagline: هرچی می‌خوای، قیمتش رو بدون!



This is a Persian-first product for Persian-speaking users in Iran.



1. Product Vision



BegoChand helps users find the latest available prices across major markets in Iran.



The primary product principle is:



Simplicity and speed in finding prices.



Users should be able to find the price of an asset with minimal effort.



Do not make the homepage look like a complicated professional trading terminal.



It should feel like a premium, modern, trustworthy, and highly usable financial information platform.



2. Supported Markets



Design the interface for four main categories:



1. Cryptocurrency — dynamically ranked Top 50 cryptocurrencies.

2. Currencies — worldwide official currencies and separate Iranian free-market exchange rates.

3. Gold and coins — Iranian gold, coins, and international precious metals.

4. Cars — Iranian domestic, assembled, and commonly traded imported cars, both new and used.



3. Brand Identity



Use a premium fintech visual language.



Primary colors:



- Deep navy: #101B2D

- Secondary navy: #17283D

- Teal: #16B8A6

- Gold: #D6AD62

- Neutral background: #F4F6F8



Use red carefully for negative price changes.



Design a minimal and recognizable brand mark for BegoChand. The logo should be suitable for desktop navigation, mobile headers, and favicon usage.



Do not make the logo overly complicated.



4. Language and Layout



- Persian language only in version one.

- Full right-to-left layout.

- Persian typography using Vazirmatn or another suitable licensed Persian font.

- Proper Persian number formatting.

- Display monetary units clearly.

- Use consistent spacing and typography.

- Ensure excellent mobile responsiveness.



Do not add English navigation labels or English content to the user-facing interface.



5. Light and Dark Themes



Implement both light and dark themes.



- Light theme should be the default.

- Dark theme should use deep navy backgrounds and carefully selected contrasting text colors.

- Add a clear theme toggle in the header.

- Remember the user's selected theme.

- Ensure charts, tables, cards, menus, dialogs, and all interactive components support both themes.



6. Homepage Structure



Design the homepage in the following order:



1. Header with brand logo, navigation, search access, and theme toggle.

2. Prominent global search field with autocomplete-style suggestions.

3. Four visually distinct market category shortcuts.

4. Popular market prices.

5. Market overview section.

6. Trending assets and notable price movements.

7. Useful market tools and calculators.

8. Footer with navigation and informational links.



The search experience is the most important homepage component.



Users should be able to search for examples such as:



- دلار آمریکا

- یورو

- طلای ۱۸ عیار

- سکه امامی

- بیت‌کوین

- تتر

- قیمت خودرو



7. Main Pages



Create UI designs for:



- Homepage

- Cryptocurrency

- Currencies

- Gold and coins

- Cars

- Asset details

- Market comparison

- Calculators

- Historical prices



Use a consistent design system across all pages.



8. Asset Details



Each asset detail page should support:



- Asset name and symbol

- Current price

- Price change percentage

- Last updated timestamp

- Price history chart

- Time-range selector

- Key asset information

- Related assets

- Data source attribution area



Design clear loading, unavailable, stale-data, and error states.



9. Price Tables



Price tables must be:



- Clean and readable.

- Mobile-friendly.

- Searchable.

- Sortable.

- Easy to scan.

- Consistent in displaying price, unit, change, and update time.



Use clear visual indicators for positive and negative movements.



Do not use fake prices that look like real market data.



For initial UI demonstrations, label all sample values clearly as demo data.



10. Technical Requirements



Use:



- React

- TypeScript

- Tailwind CSS

- shadcn/ui

- Reusable components

- Clean component architecture



Prepare the UI for later integration with Supabase and server-side market data APIs.



Do not expose API keys or create direct external API requests.



11. Important Design Restrictions



- Avoid generic template-like dashboards.

- Avoid excessive gradients, shadows, and decorative effects.

- Avoid unnecessary animations.

- Prioritize speed, accessibility, and readability.

- Avoid overcrowded homepage sections.

- Make search and price discovery the main user journey.

- Do not use unlicensed fonts or brand assets.



12. Current Task



Build the frontend UI for Phase 1 only.



Create the homepage and the main market pages with realistic layouts and clearly labeled demonstration data.



Implement both themes and the Persian RTL experience.



Do not connect real price APIs or build the production database yet.



Do not claim that demonstration prices are live.



After implementation, provide a summary of the pages, components, theme system, and remaining work required for the next phase.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://iran-market-mosaic.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bc7a90d5-fcf3-4b57-9bb4-1e9ea3b28c3d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
