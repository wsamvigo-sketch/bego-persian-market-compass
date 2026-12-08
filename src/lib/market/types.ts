export type CategoryKey = "crypto" | "currency" | "gold" | "car";
export type Unit = "تومان" | "دلار";
/** ok: fresh price · stale: last price is old · unavailable: no price to show */
export type AssetStatus = "ok" | "stale" | "unavailable";

/**
 * What a headline price represents. Different kinds are never interchangeable:
 * an official reference rate is not a free-market price, and a used-car estimate
 * is not a confirmed sale price.
 */
export type PriceKind = "global" | "free" | "official" | "market" | "car-new" | "car-used";

export const PRICE_KINDS: Record<PriceKind, { label: string; note: string }> = {
  global: { label: "بازار جهانی", note: "قیمت در بازارهای جهانی است و به دلار اعلام می‌شود." },
  free: {
    label: "بازار آزاد ایران",
    note: "نرخ خرید و فروش اسکناس در بازار آزاد ایران است.",
  },
  official: {
    label: "نرخ مرجع رسمی",
    note: "نرخ اعلامی مرجع رسمی است؛ با قیمت بازار آزاد یکی نیست و در بازار آزاد با این نرخ معامله نمی‌شود.",
  },
  market: { label: "بازار ایران", note: "قیمت در بازار طلا و سکهٔ ایران است." },
  "car-new": {
    label: "قیمت بازار صفر",
    note: "قیمت خودروی صفر در بازار آزاد است و با قیمت کارخانه فرق دارد.",
  },
  "car-used": {
    label: "ارزش تخمینی کارکرده",
    note: "برآوردی از ارزش بازار بر پایهٔ آگهی‌هاست؛ قیمت معاملهٔ قطعی نیست.",
  },
};

export interface AssetFact {
  label: string;
  value: string;
}

export interface PriceRange {
  low: number;
  high: number;
}

export type Gearbox = "manual" | "automatic";
export type FuelType = "petrol" | "dual" | "hybrid" | "diesel" | "electric";

export const GEARBOX_LABEL: Record<Gearbox, string> = { manual: "دستی", automatic: "اتوماتیک" };
export const FUEL_LABEL: Record<FuelType, string> = {
  petrol: "بنزینی",
  dual: "دوگانه‌سوز",
  hybrid: "هیبرید",
  diesel: "دیزلی",
  electric: "برقی",
};

/** Vehicle-specific fields. Asking prices live in `listing`, never in the headline price. */
export interface VehicleInfo {
  maker: string;
  /** Model family shared by every trim and model year, e.g. «پژو ۲۰۷». */
  model: string;
  condition: "new" | "used";
  modelYear: string;
  trim: string;
  /** Used cars only. */
  mileageKm: number | null;
  /** Used cars only, e.g. «بدون رنگ». */
  bodyCondition: string | null;
  gearbox: Gearbox | null;
  fuel: FuelType | null;
  /** Manufacturer list price; null when none is published (imports, used cars). */
  factoryPrice: number | null;
  /** Used cars only: the band around the estimated market value. */
  estimateRange: PriceRange | null;
  /** Advertised asking prices collected from listings; never confirmed sale prices. */
  listing: { range: PriceRange; sampleCount: number; periodDays: number } | null;
}

export interface Asset {
  id: string;
  name: string;
  nameEn?: string;
  /** Ticker or short descriptor shown next to the name. */
  symbol: string;
  /** ISO 4217 code; currencies only. */
  isoCode?: string;
  category: CategoryKey;
  group: string;
  unit: Unit;
  priceKind: PriceKind;
  price: number | null;
  /** 24h change in percent. */
  change: number | null;
  updatedAt: string;
  status: AssetStatus;
  /** Display name of the data source. */
  source: string;
  rank?: number;
  /** Market capitalisation in the asset's unit; when present it decides the rank. */
  marketCap?: number;
  vehicle?: VehicleInfo;
  facts: AssetFact[];
  /** Aliases people type: other spellings, short names, English names. */
  keywords: string[];
}

export interface CategoryGroup {
  key: string;
  label: string;
  description?: string;
}

export interface CategoryInfo {
  key: CategoryKey;
  label: string;
  description: string;
  to: "/crypto" | "/currencies" | "/gold" | "/cars";
  /** Fixed length of a ranked list (top 50); unset for open-ended markets. */
  listSize?: number;
  groups: CategoryGroup[];
  keywords: string[];
}

export interface PricePoint {
  t: number;
  price: number;
}

export type RangeKey = "1d" | "1w" | "1m" | "3m" | "1y";
