import { describe, expect, it } from "vitest";

import { sortAssets } from "@/components/market/PriceTable";
import { calcGoldPrice, calcProfitLoss, convertToToman } from "@/lib/calculators";
import { parseLocalizedNumber } from "@/lib/format";
import {
  getAllAssets,
  getAsset,
  getAssetsByCategory,
  getHistory,
  getVehicleVariants,
  rankAssets,
  searchAssets,
  searchCategories,
} from "@/lib/market/repository";
import { visibleCount } from "@/lib/market/search-params";

describe("search", () => {
  it.each([
    ["دلار آمریکا", "usd"],
    ["یورو", "eur"],
    ["طلای ۱۸ عیار", "gold-18"],
    ["سکه امامی", "coin-emami"],
    ["بیت‌کوین", "btc"],
    ["بیت کوین", "btc"],
    ["تتر", "usdt"],
    ["دلار", "usd"],
    ["دلار آزاد", "usd"],
    ["دلار رسمی", "usd-official"],
    ["طلا", "gold-18"],
    ["پژو ۲۰۷", "peugeot-207"],
    ["پژو 207", "peugeot-207"],
    ["bitcoin", "btc"],
    ["BTC", "btc"],
    ["قیمت سکه", "coin-emami"],
  ])("finds %s first", (query, id) => {
    expect(searchAssets(query)[0]?.id).toBe(id);
  });

  it("lists each asset once", () => {
    const ids = searchAssets("دلار", 50).map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns nothing for text that matches no asset", () => {
    expect(searchAssets("موز")).toEqual([]);
  });

  it("keeps free-market and official dollars as separate price kinds", () => {
    const kinds = Object.fromEntries(
      getAllAssets()
        .filter((a) => a.symbol === "USD")
        .map((a) => [a.id, a.priceKind]),
    );
    expect(kinds).toEqual({ usd: "free", "usd-official": "official" });
  });

  it("offers only free-market and official currency rates, each with an ISO code", () => {
    const currencies = getAssetsByCategory("currency");
    expect(new Set(currencies.map((a) => a.priceKind))).toEqual(new Set(["free", "official"]));
    for (const a of currencies) expect(a.isoCode).toMatch(/^[A-Z]{3}$/);
  });

  it("maps «قیمت خودرو» to the cars market", () => {
    expect(searchCategories("قیمت خودرو").map((c) => c.key)).toEqual(["car"]);
  });
});

describe("numbers typed in Persian", () => {
  it("parses Persian digits, separators and decimals", () => {
    expect(parseLocalizedNumber("۱٬۲۵۰٫۵")).toBe(1250.5);
    expect(parseLocalizedNumber("abc")).toBeNull();
  });
});

describe("calculators", () => {
  it("adds wage, profit and tax on wage+profit to raw gold", () => {
    const r = calcGoldPrice({
      weightGrams: 2,
      pricePerGram: 1000,
      wagePercent: 10,
      profitPercent: 10,
      taxPercent: 10,
    });
    expect(r).toEqual({ base: 2000, wage: 200, profit: 220, tax: 42, total: 2462 });
  });

  it("reports loss as a negative percent", () => {
    expect(calcProfitLoss(100, 80, 5)).toEqual({ cost: 500, value: 400, diff: -100, percent: -20 });
  });

  it("converts dollar-priced assets through the dollar rate", () => {
    expect(convertToToman(2, 50, "دلار", 1000)).toBe(100_000);
    expect(convertToToman(2, 50, "تومان", 1000)).toBe(100);
  });
});

describe("vehicles", () => {
  it("never uses an asking price as the headline price and marks used values as estimates", () => {
    for (const a of getAllAssets().filter((x) => x.category === "car")) {
      expect(a.vehicle).toBeDefined();
      expect(a.priceKind).toBe(a.vehicle?.condition === "used" ? "car-used" : "car-new");
      if (a.vehicle?.condition === "used") {
        expect(a.vehicle.factoryPrice).toBeNull();
        expect(a.vehicle.mileageKm).not.toBeNull();
        expect(a.vehicle.estimateRange).not.toBeNull();
      }
    }
  });
});

describe("vehicle variants", () => {
  it("lists every trim and model year of the same model, new cars first", () => {
    const base = getAsset("peugeot-207");
    expect(base).toBeDefined();
    expect(getVehicleVariants(base!).map((a) => a.id)).toEqual([
      "peugeot-207",
      "peugeot-207-auto",
      "peugeot-207-used",
    ]);
  });
});

describe("crypto ranking", () => {
  it("re-ranks by market capitalisation when it is supplied", () => {
    const [a, b, c] = getAssetsByCategory("crypto");
    const ranked = rankAssets([
      { ...a!, rank: 1, marketCap: 10 },
      { ...b!, rank: 2, marketCap: 30 },
      { ...c!, rank: 3, marketCap: 20 },
    ]);
    expect(ranked.map((x) => [x.id, x.rank])).toEqual([
      [b!.id, 1],
      [c!.id, 2],
      [a!.id, 3],
    ]);
  });

  it("shows 25 of a 50-row list first and all 50 once expanded", () => {
    expect(visibleCount(50, undefined)).toBe(25);
    expect(visibleCount(50, "all")).toBe(50);
    expect(visibleCount(16, undefined)).toBe(16);
  });
});

describe("price table", () => {
  it("keeps assets without a price at the bottom in both directions", () => {
    const all = getAllAssets();
    expect(sortAssets(all, "price", "asc").at(-1)?.price).toBeNull();
    expect(sortAssets(all, "price", "desc").at(-1)?.price).toBeNull();
  });

  it("ends every history series at the current price", () => {
    for (const a of getAllAssets()) {
      const h = getHistory(a, "1m");
      if (a.price === null) expect(h).toEqual([]);
      else expect(h.at(-1)?.price).toBeCloseTo(a.price, 6);
    }
  });
});
