export interface GoldCalcInput {
  weightGrams: number;
  pricePerGram: number;
  wagePercent: number;
  profitPercent: number;
  taxPercent: number;
}

export interface GoldCalcResult {
  base: number;
  wage: number;
  profit: number;
  tax: number;
  total: number;
}

/**
 * Finished-gold price: raw gold + making wage + seller profit (on gold and wage)
 * + tax (on wage and profit only).
 */
export function calcGoldPrice(input: GoldCalcInput): GoldCalcResult {
  const base = input.weightGrams * input.pricePerGram;
  const wage = (base * input.wagePercent) / 100;
  const profit = ((base + wage) * input.profitPercent) / 100;
  const tax = ((wage + profit) * input.taxPercent) / 100;
  return { base, wage, profit, tax, total: base + wage + profit + tax };
}

export interface ProfitLossResult {
  cost: number;
  value: number;
  diff: number;
  percent: number;
}

export function calcProfitLoss(
  buyPrice: number,
  currentPrice: number,
  quantity: number,
): ProfitLossResult {
  const cost = buyPrice * quantity;
  const value = currentPrice * quantity;
  const diff = value - cost;
  return { cost, value, diff, percent: cost === 0 ? 0 : (diff / cost) * 100 };
}

/** Converts an amount of an asset to toman. Dollar-priced assets go through the dollar rate. */
export function convertToToman(
  amount: number,
  price: number,
  unit: "تومان" | "دلار",
  usdRate: number,
): number {
  return amount * price * (unit === "دلار" ? usdRate : 1);
}
