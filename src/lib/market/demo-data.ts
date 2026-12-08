import type {
  Asset,
  AssetFact,
  AssetStatus,
  CategoryInfo,
  CategoryKey,
  FuelType,
  Gearbox,
  PriceKind,
  Unit,
  VehicleInfo,
} from "./types";

/**
 * DEMO DATA ONLY. Every price below is a round placeholder, not a market quote.
 * Phase 2 replaces this module with server-side reads; nothing else imports it
 * except ./repository.ts.
 */

export const CATEGORIES: Record<CategoryKey, CategoryInfo> = {
  crypto: {
    key: "crypto",
    label: "ارز دیجیتال",
    description: "۵۰ ارز دیجیتال برتر بر اساس رتبهٔ بازار",
    to: "/crypto",
    listSize: 50,
    groups: [],
    keywords: ["رمزارز", "کریپتو", "crypto"],
  },
  currency: {
    key: "currency",
    label: "ارز",
    description: "نرخ بازار آزاد ایران و نرخ مرجع رسمی؛ هر کدام جدا",
    to: "/currencies",
    groups: [
      {
        key: "free",
        label: "بازار آزاد ایران",
        description: "نرخ خرید و فروش اسکناس در بازار آزاد ایران، به تومان.",
      },
      {
        key: "official",
        label: "نرخ مرجع رسمی",
        description:
          "نرخ اعلامی مرجع رسمی. این نرخ با قیمت بازار آزاد یکی نیست و در بازار آزاد با آن معامله نمی‌شود.",
      },
    ],
    keywords: ["صرافی", "نرخ ارز"],
  },
  gold: {
    key: "gold",
    label: "طلا و سکه",
    description: "طلا، سکه و فلزات گران‌بهای جهانی",
    to: "/gold",
    groups: [
      { key: "gold", label: "طلا" },
      { key: "coin", label: "سکه" },
      { key: "metal", label: "فلزات جهانی" },
    ],
    keywords: ["طلا", "سکه", "فلز"],
  },
  car: {
    key: "car",
    label: "خودرو",
    description: "خودروهای داخلی، مونتاژی و وارداتی؛ صفر و کارکرده",
    to: "/cars",
    groups: [
      { key: "domestic", label: "داخلی" },
      { key: "assembled", label: "مونتاژی" },
      { key: "imported", label: "وارداتی" },
    ],
    keywords: ["خودرو", "ماشین", "اتومبیل"],
  },
};

export const CATEGORY_ORDER: CategoryKey[] = ["crypto", "currency", "gold", "car"];

/** Fixed timestamp so demo "last updated" values never pretend to be live. */
const DEMO_BASE = Date.UTC(2026, 10, 29, 9, 0, 0);
/** Shown wherever a source name appears, until real sources are connected. */
const DEMO_SOURCE = "نمونهٔ نمایشی (بدون منبع واقعی)";

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface Extra {
  status?: AssetStatus;
  rank?: number;
  facts?: AssetFact[];
  keywords?: string[];
  flat?: boolean;
  en?: string;
  kind?: PriceKind;
  iso?: string;
  vehicle?: VehicleInfo;
}

const VOLATILITY: Record<CategoryKey, number> = {
  crypto: 1,
  currency: 0.35,
  gold: 0.45,
  car: 0.25,
};

function defaultKind(category: CategoryKey, group: string): PriceKind {
  if (category === "crypto") return "global";
  if (category === "currency") return group === "official" ? "official" : "free";
  if (category === "gold") return group === "metal" ? "global" : "market";
  return "car-new";
}

function asset(
  id: string,
  name: string,
  symbol: string,
  category: CategoryKey,
  group: string,
  unit: Unit,
  price: number,
  extra: Extra = {},
): Asset {
  const h = hash(id);
  const status = extra.status ?? "ok";
  const change = extra.flat
    ? 0
    : Math.round((((h % 601) - 280) / 100) * VOLATILITY[category] * 100) / 100;
  const minutesAgo = status === "stale" ? 60 * 26 : h % 12;
  const base: Asset = {
    id,
    name,
    symbol,
    category,
    group,
    unit,
    priceKind: extra.kind ?? defaultKind(category, group),
    price: status === "unavailable" ? null : price,
    change: status === "unavailable" ? null : change,
    updatedAt: new Date(DEMO_BASE - minutesAgo * 60_000).toISOString(),
    status,
    source: DEMO_SOURCE,
    facts: extra.facts ?? [],
    keywords: extra.keywords ?? [],
  };
  if (extra.rank !== undefined) base.rank = extra.rank;
  if (extra.en !== undefined) base.nameEn = extra.en;
  if (extra.iso !== undefined) base.isoCode = extra.iso;
  if (extra.vehicle !== undefined) base.vehicle = extra.vehicle;
  return base;
}

/** Rank is passed in here only for the demo; real data supplies it per refresh. */
const crypto = (
  rank: number,
  id: string,
  name: string,
  symbol: string,
  en: string,
  price: number,
  extra: Extra = {},
) => asset(id, name, symbol, "crypto", "all", "دلار", price, { rank, en, ...extra });

const cur = (
  id: string,
  name: string,
  symbol: string,
  en: string,
  group: "free" | "official",
  price: number,
  extra: Extra = {},
) => asset(id, name, symbol, "currency", group, "تومان", price, { en, iso: symbol, ...extra });

const round = (n: number, step: number) => Math.round(n / step) * step;

interface CarInput {
  id: string;
  name: string;
  en: string;
  group: "domestic" | "assembled" | "imported";
  maker: string;
  /** Model family shared by every trim and year. */
  model: string;
  trim: string;
  gearbox: Gearbox;
  fuel: FuelType;
  year: string;
  price: number;
  /** Set for used cars. */
  used?: { mileageKm: number; body: string };
  keywords?: string[];
}

function car(c: CarInput): Asset {
  const h = hash(c.id);
  const isUsed = c.used !== undefined;
  const step = 10_000_000;
  const vehicle: VehicleInfo = {
    maker: c.maker,
    model: c.model,
    condition: isUsed ? "used" : "new",
    modelYear: c.year,
    trim: c.trim,
    mileageKm: c.used?.mileageKm ?? null,
    bodyCondition: c.used?.body ?? null,
    gearbox: c.gearbox,
    fuel: c.fuel,
    factoryPrice:
      isUsed || c.group === "imported"
        ? null
        : round(c.price * (c.group === "domestic" ? 0.7 : 0.82), step),
    estimateRange: isUsed
      ? { low: round(c.price * 0.94, step), high: round(c.price * 1.06, step) }
      : null,
    listing: {
      range: { low: round(c.price * 0.96, step), high: round(c.price * 1.09, step) },
      sampleCount: 20 + (h % 60),
      periodDays: 7,
    },
  };
  return asset(
    c.id,
    c.name,
    `${isUsed ? "کارکرده" : "صفر"} · مدل ${c.year}`,
    "car",
    c.group,
    "تومان",
    c.price,
    {
      en: c.en,
      kind: isUsed ? "car-used" : "car-new",
      vehicle,
      keywords: [c.maker, c.model, isUsed ? "کارکرده" : "صفر", ...(c.keywords ?? [])],
    },
  );
}

export const DEMO_ASSETS: Asset[] = [
  // ارز دیجیتال
  crypto(1, "btc", "بیت‌کوین", "BTC", "Bitcoin", 100_000, { keywords: ["بیت"] }),
  crypto(2, "eth", "اتریوم", "ETH", "Ethereum", 4_000, { keywords: ["اتر", "اتریوم"] }),
  crypto(3, "usdt", "تتر", "USDT", "Tether", 1, { flat: true, keywords: ["دلار تتر"] }),
  crypto(4, "bnb", "بایننس‌کوین", "BNB", "BNB", 800, { keywords: ["بی‌ان‌بی", "binance"] }),
  crypto(5, "sol", "سولانا", "SOL", "Solana", 200),
  crypto(6, "xrp", "ریپل", "XRP", "XRP", 2, { keywords: ["ripple", "ایکس‌آرپی"] }),
  crypto(7, "usdc", "یواس‌دی کوین", "USDC", "USD Coin", 1, { flat: true }),
  crypto(8, "doge", "دوج‌کوین", "DOGE", "Dogecoin", 0.2, { keywords: ["دوج"] }),
  crypto(9, "ada", "کاردانو", "ADA", "Cardano", 0.5),
  crypto(10, "trx", "ترون", "TRX", "TRON", 0.3),
  crypto(11, "ton", "تون‌کوین", "TON", "Toncoin", 3, { keywords: ["تون"] }),
  crypto(12, "avax", "آوالانچ", "AVAX", "Avalanche", 25, { keywords: ["اولانچ"] }),
  crypto(13, "link", "چین‌لینک", "LINK", "Chainlink", 15),
  crypto(14, "dot", "پولکادات", "DOT", "Polkadot", 4),
  crypto(15, "ltc", "لایت‌کوین", "LTC", "Litecoin", 100),
  crypto(16, "xlm", "استلار", "XLM", "Stellar", 0.4, { status: "stale" }),

  // ارز — بازار آزاد ایران
  cur("usd", "دلار آمریکا", "USD", "US Dollar", "free", 100_000, {
    keywords: ["دلار", "دلار آزاد", "دلار بازار آزاد", "dollar"],
  }),
  cur("eur", "یورو", "EUR", "Euro", "free", 110_000, { keywords: ["یورو آزاد"] }),
  cur("gbp", "پوند انگلیس", "GBP", "British Pound", "free", 130_000, {
    keywords: ["پوند", "پوند آزاد"],
  }),
  cur("aed", "درهم امارات", "AED", "UAE Dirham", "free", 27_000, { keywords: ["درهم"] }),
  cur("try", "لیر ترکیه", "TRY", "Turkish Lira", "free", 3_000, {
    keywords: ["لیر"],
    status: "stale",
  }),
  cur("cad", "دلار کانادا", "CAD", "Canadian Dollar", "free", 72_000),
  cur("aud", "دلار استرالیا", "AUD", "Australian Dollar", "free", 65_000),
  cur("cny", "یوان چین", "CNY", "Chinese Yuan", "free", 14_000, { keywords: ["یوان"] }),
  // ارز — نرخ مرجع رسمی
  cur("usd-official", "دلار آمریکا (رسمی)", "USD", "US Dollar", "official", 60_000, {
    keywords: ["دلار رسمی", "دلار دولتی"],
  }),
  cur("eur-official", "یورو (رسمی)", "EUR", "Euro", "official", 66_000, {
    keywords: ["یورو رسمی"],
  }),
  cur("gbp-official", "پوند انگلیس (رسمی)", "GBP", "British Pound", "official", 78_000),
  cur("chf-official", "فرانک سوئیس (رسمی)", "CHF", "Swiss Franc", "official", 70_000, {
    keywords: ["فرانک"],
  }),
  cur("jpy-official", "۱۰۰ ین ژاپن (رسمی)", "JPY", "Japanese Yen", "official", 40_000, {
    keywords: ["ین"],
  }),
  cur("inr-official", "روپیهٔ هند (رسمی)", "INR", "Indian Rupee", "official", 700, {
    keywords: ["روپیه"],
  }),

  // طلا و سکه
  asset("gold-18", "طلای ۱۸ عیار", "هر گرم", "gold", "gold", "تومان", 10_000_000, {
    en: "18K Gold",
    keywords: ["طلا", "گرم طلا", "طلا ۱۸"],
  }),
  asset("gold-24", "طلای ۲۴ عیار", "هر گرم", "gold", "gold", "تومان", 13_300_000, {
    en: "24K Gold",
    keywords: ["طلا ۲۴"],
  }),
  asset("mesghal", "مثقال طلا", "هر مثقال", "gold", "gold", "تومان", 43_000_000, {
    keywords: ["آبشده", "مظنه"],
  }),
  asset("gold-used", "طلای دست دوم", "هر گرم", "gold", "gold", "تومان", 9_800_000),
  asset("coin-emami", "سکه امامی", "طرح جدید", "gold", "coin", "تومان", 100_000_000, {
    keywords: ["سکه", "سکه تمام", "تمام سکه", "سکه طرح جدید"],
  }),
  asset("coin-bahar", "سکه بهار آزادی", "طرح قدیم", "gold", "coin", "تومان", 95_000_000, {
    keywords: ["سکه طرح قدیم"],
  }),
  asset("coin-half", "نیم‌سکه", "نیم", "gold", "coin", "تومان", 55_000_000, {
    keywords: ["نیم سکه", "سکه نیم"],
  }),
  asset("coin-quarter", "ربع‌سکه", "ربع", "gold", "coin", "تومان", 30_000_000, {
    keywords: ["ربع سکه", "سکه ربع"],
  }),
  asset("coin-gram", "سکه گرمی", "یک گرم", "gold", "coin", "تومان", 15_000_000),
  asset("ounce-gold", "انس طلا", "XAU", "gold", "metal", "دلار", 4_000, {
    en: "Gold Ounce",
    keywords: ["اونس طلا", "طلای جهانی"],
  }),
  asset("ounce-silver", "انس نقره", "XAG", "gold", "metal", "دلار", 50, {
    en: "Silver Ounce",
    keywords: ["نقره", "اونس نقره"],
  }),
  asset("platinum", "پلاتین", "XPT", "gold", "metal", "دلار", 1_500, { en: "Platinum" }),
  asset("palladium", "پالادیوم", "XPD", "gold", "metal", "دلار", 1_200, {
    en: "Palladium",
    status: "unavailable",
  }),

  // خودرو — صفر
  car({
    id: "peugeot-207",
    name: "پژو ۲۰۷ دستی",
    en: "Peugeot 207",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۷",
    trim: "دستی",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 1_000_000_000,
    keywords: ["۲۰۷", "پژو"],
  }),
  car({
    id: "peugeot-207-auto",
    name: "پژو ۲۰۷ اتوماتیک",
    en: "Peugeot 207",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۷",
    trim: "اتوماتیک",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 1_250_000_000,
    keywords: ["۲۰۷", "پژو"],
  }),
  car({
    id: "soren-plus",
    name: "سمند سورن پلاس",
    en: "Samand Soren Plus",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "سمند سورن",
    trim: "پلاس",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 800_000_000,
    keywords: ["سورن", "سمند"],
  }),
  car({
    id: "tara",
    name: "تارا دستی",
    en: "Tara",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "تارا",
    trim: "دستی",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 1_100_000_000,
  }),
  car({
    id: "dena-plus",
    name: "دنا پلاس توربو",
    en: "Dena Plus Turbo",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "دنا پلاس",
    trim: "توربو دستی",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 1_300_000_000,
    keywords: ["دنا"],
  }),
  car({
    id: "quick",
    name: "کوییک GXR",
    en: "Quick GXR",
    group: "domestic",
    maker: "سایپا",
    model: "کوییک",
    trim: "GXR",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 600_000_000,
    keywords: ["کوئیک"],
  }),
  car({
    id: "shahin",
    name: "شاهین G",
    en: "Shahin G",
    group: "domestic",
    maker: "سایپا",
    model: "شاهین",
    trim: "G دستی",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 900_000_000,
  }),
  car({
    id: "jac-s5",
    name: "جک S5",
    en: "JAC S5",
    group: "assembled",
    maker: "کرمان‌موتور",
    model: "جک S5",
    trim: "اتوماتیک",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 2_000_000_000,
  }),
  car({
    id: "mvm-x22",
    name: "ام‌وی‌ام X22 پرو",
    en: "MVM X22 Pro",
    group: "assembled",
    maker: "مدیران‌خودرو",
    model: "ام‌وی‌ام X22",
    trim: "پرو اتوماتیک",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 1_400_000_000,
  }),
  car({
    id: "tiggo-7",
    name: "چری تیگو ۷ پرو",
    en: "Chery Tiggo 7 Pro",
    group: "assembled",
    maker: "مدیران‌خودرو",
    model: "چری تیگو ۷",
    trim: "پرو",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 2_500_000_000,
    keywords: ["تیگو"],
  }),
  car({
    id: "fidelity",
    name: "فیدلیتی پرایم",
    en: "Fidelity Prime",
    group: "assembled",
    maker: "بهمن‌موتور",
    model: "فیدلیتی",
    trim: "۷ نفره",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۵",
    price: 3_000_000_000,
  }),
  car({
    id: "corolla",
    name: "تویوتا کرولا",
    en: "Toyota Corolla",
    group: "imported",
    maker: "تویوتا",
    model: "تویوتا کرولا",
    trim: "هیبرید",
    gearbox: "automatic",
    fuel: "hybrid",
    year: "۲۰۲۶",
    price: 4_000_000_000,
    keywords: ["کرولا"],
  }),
  car({
    id: "elantra",
    name: "هیوندای النترا",
    en: "Hyundai Elantra",
    group: "imported",
    maker: "هیوندای",
    model: "هیوندای النترا",
    trim: "فول",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۲۰۲۶",
    price: 3_500_000_000,
    keywords: ["النترا"],
  }),
  // خودرو — کارکرده
  car({
    id: "peugeot-207-used",
    name: "پژو ۲۰۷ دستی",
    en: "Peugeot 207",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۷",
    trim: "دستی",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۲",
    price: 850_000_000,
    used: { mileageKm: 60_000, body: "بدون رنگ" },
    keywords: ["۲۰۷", "پژو"],
  }),
  car({
    id: "peugeot-206-used",
    name: "پژو ۲۰۶ تیپ ۲",
    en: "Peugeot 206",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۶",
    trim: "تیپ ۲",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۰",
    price: 650_000_000,
    used: { mileageKm: 80_000, body: "بدون رنگ" },
    keywords: ["۲۰۶", "پژو"],
  }),
  car({
    id: "peugeot-206-1397-used",
    name: "پژو ۲۰۶ تیپ ۲",
    en: "Peugeot 206",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۶",
    trim: "تیپ ۲",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۳۹۷",
    price: 520_000_000,
    used: { mileageKm: 150_000, body: "یک لکه رنگ" },
    keywords: ["۲۰۶", "پژو"],
  }),
  car({
    id: "peugeot-206-t5-used",
    name: "پژو ۲۰۶ تیپ ۵",
    en: "Peugeot 206",
    group: "domestic",
    maker: "ایران‌خودرو",
    model: "پژو ۲۰۶",
    trim: "تیپ ۵",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۴۰۰",
    price: 760_000_000,
    used: { mileageKm: 75_000, body: "بدون رنگ" },
    keywords: ["۲۰۶", "پژو"],
  }),
  car({
    id: "pride-131-used",
    name: "پراید ۱۳۱",
    en: "Pride 131",
    group: "domestic",
    maker: "سایپا",
    model: "پراید ۱۳۱",
    trim: "SE",
    gearbox: "manual",
    fuel: "petrol",
    year: "۱۳۹۸",
    price: 350_000_000,
    used: { mileageKm: 140_000, body: "یک لکه رنگ" },
    keywords: ["پراید"],
  }),
  car({
    id: "haima-s7-used",
    name: "هایما S7",
    en: "Haima S7",
    group: "assembled",
    maker: "ایران‌خودرو",
    model: "هایما S7",
    trim: "توربو",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۱۴۰۱",
    price: 1_700_000_000,
    used: { mileageKm: 60_000, body: "بدون رنگ" },
  }),
  car({
    id: "sportage-used",
    name: "کیا اسپورتیج",
    en: "Kia Sportage",
    group: "imported",
    maker: "کیا",
    model: "کیا اسپورتیج",
    trim: "فول",
    gearbox: "automatic",
    fuel: "petrol",
    year: "۲۰۱۷",
    price: 5_000_000_000,
    used: { mileageKm: 110_000, body: "دو لکه رنگ" },
    keywords: ["اسپورتیج"],
  }),
];

export const POPULAR_IDS = [
  "usd",
  "eur",
  "gold-18",
  "coin-emami",
  "btc",
  "usdt",
  "mesghal",
  "peugeot-207",
];
