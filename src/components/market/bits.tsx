import { ArrowDown, ArrowUp, Banknote, Bitcoin, CarFront, Coins, Minus } from "lucide-react";
import type { ReactNode } from "react";

import { formatDate, formatNumber, formatPercent, formatTime } from "@/lib/format";
import { PRICE_KINDS } from "@/lib/market/types";
import type { Asset, CategoryKey, PriceKind } from "@/lib/market/types";
import { cn } from "@/lib/utils";

export const CATEGORY_ICON = {
  crypto: Bitcoin,
  currency: Banknote,
  gold: Coins,
  car: CarFront,
} as const;

export const CATEGORY_TONE: Record<CategoryKey, string> = {
  crypto: "bg-cat-crypto/12 text-cat-crypto",
  currency: "bg-cat-currency/12 text-cat-currency",
  gold: "bg-cat-gold/15 text-cat-gold",
  car: "bg-cat-car/12 text-cat-car",
};

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", className)}>{children}</div>;
}

export function DemoBadge({
  className,
  label = "دادهٔ نمایشی",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-gold/50 bg-gold/15 px-2 py-0.5 text-[11px] font-medium text-gold-strong",
        className,
      )}
    >
      {label}
    </span>
  );
}

export function AssetIcon({ category, className }: { category: CategoryKey; className?: string }) {
  const Icon = CATEGORY_ICON[category];
  return (
    <span
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
        CATEGORY_TONE[category],
        className,
      )}
      aria-hidden="true"
    >
      <Icon className="size-[55%]" />
    </span>
  );
}

export function ChangeBadge({
  value,
  className,
  pill = false,
}: {
  value: number | null;
  className?: string;
  pill?: boolean;
}) {
  if (value === null) {
    return <span className={cn("text-sm text-muted-foreground", className)}>—</span>;
  }
  const up = value > 0;
  const down = value < 0;
  const Icon = up ? ArrowUp : down ? ArrowDown : Minus;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-sm font-medium",
        up && "text-positive",
        down && "text-negative",
        !up && !down && "text-muted-foreground",
        pill && "rounded-full px-2 py-0.5",
        pill && up && "bg-positive/12",
        pill && down && "bg-negative/12",
        pill && !up && !down && "bg-muted",
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="sr-only">{up ? "افزایش" : down ? "کاهش" : "بدون تغییر"}</span>
      {formatPercent(value)}
    </span>
  );
}

export function PriceValue({
  asset,
  className,
  unitClassName,
  approx = false,
}: {
  asset: Pick<Asset, "price" | "unit">;
  className?: string;
  unitClassName?: string;
  /** Estimates are prefixed with «حدود» so they are never read as an exact price. */
  approx?: boolean;
}) {
  if (asset.price === null) {
    return <span className={cn("text-sm text-muted-foreground", className)}>ناموجود</span>;
  }
  return (
    <span
      className={cn(
        "inline-flex min-w-0 flex-wrap items-baseline gap-x-1 font-semibold",
        className,
      )}
    >
      {approx && (
        <span className={cn("text-xs font-normal text-muted-foreground", unitClassName)}>حدود</span>
      )}
      {formatNumber(asset.price)}
      <span className={cn("text-xs font-normal text-muted-foreground", unitClassName)}>
        {asset.unit}
      </span>
    </span>
  );
}

export function UpdatedAt({
  asset,
  className,
}: {
  asset: Pick<Asset, "updatedAt" | "status">;
  className?: string;
}) {
  if (asset.status === "unavailable") {
    return <StatusBadge status="unavailable" className={cn(className)} />;
  }
  const stale = asset.status === "stale";
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
      suppressHydrationWarning
    >
      {formatDate(asset.updatedAt)}، {formatTime(asset.updatedAt)}
      {stale && (
        <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
          قدیمی
        </span>
      )}
    </span>
  );
}

const STATUS_LABEL = { ok: "به‌روز", stale: "قدیمی", unavailable: "ناموجود" } as const;

/** Explicit freshness state of a price. */
export function StatusBadge({
  status,
  className,
}: {
  status: Asset["status"];
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
        status === "ok" && "bg-positive/12 text-positive",
        status === "stale" && "bg-warning/15 text-warning",
        status === "unavailable" && "bg-muted text-muted-foreground",
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Says which market a price belongs to, so different markets are never read as one. */
export function KindBadge({ kind, className }: { kind: PriceKind; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        kind === "official" || kind === "car-used"
          ? "border-gold/50 bg-gold/10 text-gold-strong"
          : "border-teal/40 bg-accent text-teal-strong",
        className,
      )}
    >
      {PRICE_KINDS[kind].label}
    </span>
  );
}

/** One-line descriptor under an asset name; tells apart items that share a name. */
export function assetSubtitle(asset: Asset): string {
  const v = asset.vehicle;
  if (v) {
    return [
      v.condition === "used" ? "کارکرده" : "صفر",
      `مدل ${v.modelYear}`,
      v.trim,
      v.mileageKm !== null ? `${formatNumber(v.mileageKm)} کیلومتر` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (asset.category === "currency")
    return `${asset.symbol} · ${PRICE_KINDS[asset.priceKind].label}`;
  if (asset.category === "crypto")
    return [asset.symbol, asset.nameEn !== asset.symbol ? asset.nameEn : ""]
      .filter(Boolean)
      .join(" · ");
  return asset.symbol;
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) {
    return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 80;
  const h = 28;
  const d = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={cn(
        "h-7 w-20",
        last > first ? "text-positive" : last < first ? "text-negative" : "text-muted-foreground",
        className,
      )}
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "shrink-0 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
            o.value === value
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="border-b bg-card">
      <Container className="py-6 sm:py-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          <DemoBadge />
        </div>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted-foreground">{description}</p>
        )}
        {children}
      </Container>
    </div>
  );
}

export function SectionHeading({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-bold sm:text-xl">{title}</h2>
        {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  );
}
