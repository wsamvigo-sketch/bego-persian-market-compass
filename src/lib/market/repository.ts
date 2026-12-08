import { normalizeFa } from "@/lib/format";
import { CATEGORIES, CATEGORY_ORDER, DEMO_ASSETS, POPULAR_IDS } from "./demo-data";
import { PRICE_KINDS } from "./types";
import type { Asset, CategoryInfo, CategoryKey, PricePoint, RangeKey } from "./types";

/**
 * Single data-access seam for the UI. Phase 1 answers from demo data; Phase 2 swaps
 * these bodies for server functions + route loaders without touching components.
 */

export const IS_DEMO = true;

export function getCategories(): CategoryInfo[] {
  return CATEGORY_ORDER.map((key) => CATEGORIES[key]);
}

export function getCategory(key: CategoryKey): CategoryInfo {
  return CATEGORIES[key];
}

export function getAllAssets(): Asset[] {
  return DEMO_ASSETS;
}

/**
 * Orders a ranked market. When market capitalisation is supplied the rank is recomputed
 * from it on every read; otherwise the rank that came with the data is used.
 */
export function rankAssets(list: Asset[]): Asset[] {
  if (list.some((a) => a.marketCap !== undefined)) {
    return [...list]
      .sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1))
      .map((a, i) => ({ ...a, rank: i + 1 }));
  }
  return [...list].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
}

export function getAssetsByCategory(category: CategoryKey): Asset[] {
  const list = DEMO_ASSETS.filter((a) => a.category === category);
  return CATEGORIES[category].listSize !== undefined ? rankAssets(list) : list;
}

/** Every trim and model year of the same vehicle model, the given one included: new first, then newest year. */
export function getVehicleVariants(asset: Asset): Asset[] {
  const model = asset.vehicle?.model;
  if (!model) return [];
  return DEMO_ASSETS.filter((a) => a.vehicle?.model === model).sort(
    (a, b) =>
      Number(b.vehicle?.condition === "new") - Number(a.vehicle?.condition === "new") ||
      (b.vehicle?.modelYear ?? "").localeCompare(a.vehicle?.modelYear ?? "", "fa"),
  );
}

export function getAsset(id: string): Asset | undefined {
  return DEMO_ASSETS.find((a) => a.id === id);
}

export function getPopularAssets(): Asset[] {
  return POPULAR_IDS.flatMap((id) => {
    const a = getAsset(id);
    return a ? [a] : [];
  });
}

export function getRelatedAssets(asset: Asset, limit = 5): Asset[] {
  const sameGroup = DEMO_ASSETS.filter(
    (a) => a.id !== asset.id && a.category === asset.category && a.group === asset.group,
  );
  // The same thing quoted in another market (e.g. free-market vs official dollar) comes first.
  const twins =
    asset.category === "currency"
      ? DEMO_ASSETS.filter(
          (a) => a.id !== asset.id && a.category === "currency" && a.symbol === asset.symbol,
        )
      : [];
  const sameCategory = DEMO_ASSETS.filter(
    (a) => a.id !== asset.id && a.category === asset.category && a.group !== asset.group,
  );
  // Used cars are compared with used cars first, new with new.
  const likeFirst = (list: Asset[]) =>
    [...list].sort(
      (a, b) =>
        Number(b.vehicle?.condition === asset.vehicle?.condition) -
        Number(a.vehicle?.condition === asset.vehicle?.condition),
    );
  return [...new Set([...twins, ...likeFirst([...sameGroup, ...sameCategory])])].slice(0, limit);
}

export function getUsdRate(): number {
  return getAsset("usd")?.price ?? 0;
}

const stripPrice = (q: string) => q.replace(/^قیمت/, "");

/**
 * Text search across Persian names, English names, symbols and aliases, tolerant of
 * half-spaces, ی/ک variants and Latin or Persian digits. Best match first; each asset once.
 */
export function searchAssets(query: string, limit = 10): Asset[] {
  const q = stripPrice(normalizeFa(query));
  if (!q) return [];
  const tokens = query
    .split(/[\s\u200c]+/)
    .map(normalizeFa)
    .filter((t) => t !== "" && t !== "قیمت");
  const long = q.length >= 2;
  const scored: { asset: Asset; score: number }[] = [];
  for (const asset of DEMO_ASSETS) {
    const name = normalizeFa(asset.name);
    const others = [asset.symbol, asset.nameEn ?? "", ...asset.keywords]
      .map(normalizeFa)
      .filter(Boolean);
    let score = 0;
    if (name === q) score = 100;
    else if (others.includes(q)) score = 95;
    else if (name.startsWith(q)) score = 80;
    else if (long && others.some((o) => o.startsWith(q))) score = 70;
    else if (long && name.includes(q)) score = 60;
    else if (long) {
      const hay = [
        name,
        ...others,
        normalizeFa(PRICE_KINDS[asset.priceKind].label),
        normalizeFa(CATEGORIES[asset.category].label),
      ].join(" ");
      if (tokens.length > 1 && tokens.every((t) => hay.includes(t))) score = 50;
      else if (others.some((o) => o.includes(q))) score = 40;
    }
    if (score > 0) scored.push({ asset, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.asset);
}

export function searchCategories(query: string): CategoryInfo[] {
  const q = stripPrice(normalizeFa(query));
  if (q.length < 2) return [];
  return getCategories().filter((c) =>
    [c.label, ...c.keywords].map(normalizeFa).some((t) => t.startsWith(q)),
  );
}

// ---- Price history (deterministic demo series) ----

const DAY = 86_400_000;
export const RANGES: { key: RangeKey; label: string; points: number; stepMs: number }[] = [
  { key: "1d", label: "۱ روز", points: 24, stepMs: DAY / 24 },
  { key: "1w", label: "۱ هفته", points: 28, stepMs: DAY / 4 },
  { key: "1m", label: "۱ ماه", points: 30, stepMs: DAY },
  { key: "3m", label: "۳ ماه", points: 90, stepMs: DAY },
  { key: "1y", label: "۱ سال", points: 52, stepMs: DAY * 7 },
];

export function isRangeKey(value: unknown): value is RangeKey {
  return RANGES.some((r) => r.key === value);
}

const DAILY_VOL: Record<CategoryKey, number> = {
  crypto: 0.03,
  currency: 0.008,
  gold: 0.01,
  car: 0.004,
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Demo history that always ends at the asset's current price. Empty when there is no price. */
export function getHistory(asset: Asset, range: RangeKey): PricePoint[] {
  if (asset.price === null) return [];
  const cfg = RANGES.find((r) => r.key === range) ?? RANGES[2]!;
  const rand = seeded(hash(`${asset.id}:${range}`));
  const flat = asset.change === 0;
  const vol = (flat ? 0.0004 : DAILY_VOL[asset.category]) * Math.sqrt(cfg.stepMs / DAY);
  const walk: number[] = [0];
  for (let i = 1; i < cfg.points; i++) {
    walk.push((walk[i - 1] ?? 0) + (rand() - 0.5) * 2 * vol);
  }
  const last = walk[cfg.points - 1] ?? 0;
  // The one-day series is bridged so its total move equals the asset's 24h change.
  const total = range === "1d" && asset.change !== null ? Math.log(1 + asset.change / 100) : last;
  const end = Date.parse(asset.updatedAt);
  return walk.map((w, i) => {
    const adjusted = w + ((total - last) * i) / (cfg.points - 1);
    return {
      t: end - (cfg.points - 1 - i) * cfg.stepMs,
      price: asset.price! * Math.exp(adjusted - total),
    };
  });
}

/** Percent move across a series. */
export function seriesChange(points: PricePoint[]): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || first.price === 0) return null;
  return ((last.price - first.price) / first.price) * 100;
}
