const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Persian-digit number with grouping. Fraction digits adapt to the size unless given. */
export function formatNumber(value: number, maxFraction?: number): string {
  const abs = Math.abs(value);
  const max = maxFraction ?? (abs >= 100 ? 0 : abs >= 1 ? 2 : 4);
  return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: max }).format(value);
}

/** Absolute percentage, e.g. ۱٫۲۵٪ — direction is shown with an icon and colour, not a sign. */
export function formatPercent(value: number): string {
  return `${formatNumber(Math.abs(value), 2)}٪`;
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat("fa-IR", { notation: "compact", maximumFractionDigits: 2 }).format(
    value,
  );
}

/** Compact band such as «۹۶۰ میلیون تا ۱٫۰۹ میلیارد تومان». */
export function formatRange(low: number, high: number, unit: string): string {
  return `${formatCompact(low)} تا ${formatCompact(high)} ${unit}`;
}

/** Parses user input written with Persian, Arabic or Latin digits. Returns null when invalid. */
export function parseLocalizedNumber(input: string): number | null {
  const normalized = input
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[٬,،\s]/g, "")
    .replace(/[٫/]/g, ".");
  if (normalized === "") return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Normalises Persian text for matching: unifies ی/ک, drops half-spaces, spaces and case. */
export function normalizeFa(text: string): string {
  return text
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200f\s]+/g, "")
    .replace(/[٠-٩]/g, (d) => FA_DIGITS[AR_DIGITS.indexOf(d)] ?? d)
    .replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d)
    .toLowerCase();
}

const TZ = "Asia/Tehran";
const timeFmt = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TZ,
});
const dateFmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
  month: "long",
  timeZone: TZ,
});
const fullDateFmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: TZ,
});

export const formatTime = (t: string | number) => timeFmt.format(new Date(t));
export const formatDate = (t: string | number) => dateFmt.format(new Date(t));
export const formatFullDate = (t: string | number) => fullDateFmt.format(new Date(t));
export const formatDateTime = (t: string | number) => `${formatFullDate(t)}، ساعت ${formatTime(t)}`;
