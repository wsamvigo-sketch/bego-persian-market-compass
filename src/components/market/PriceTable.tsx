import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { formatNumber, formatRange } from "@/lib/format";
import { getHistory } from "@/lib/market/repository";
import type { SortDir, SortKey } from "@/lib/market/search-params";
import { PRICE_KINDS } from "@/lib/market/types";
import type { Asset } from "@/lib/market/types";
import { cn } from "@/lib/utils";

import {
  AssetIcon,
  assetSubtitle,
  ChangeBadge,
  PriceValue,
  Sparkline,
  StatusBadge,
  UpdatedAt,
} from "./bits";

export type TableVariant = "default" | "ranked" | "currency" | "vehicle";

export function sortAssets(list: Asset[], sort: SortKey | undefined, dir: SortDir): Asset[] {
  if (!sort) return list;
  const sign = dir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "fa") * sign;
    const av = sort === "price" ? a.price : a.change;
    const bv = sort === "price" ? b.price : b.change;
    // Assets without a value always sink to the bottom.
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return (av - bv) * sign;
  });
}

function SortHeader({
  label,
  sortKey,
  sort,
  dir,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: SortKey | undefined;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort === sortKey;
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn("px-4 py-3 text-start font-medium", className)}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
          active && "text-foreground",
        )}
      >
        {label}
        <Icon className="size-3.5" aria-hidden="true" />
      </button>
    </th>
  );
}

const th = "px-4 py-3 text-start font-medium";
const muted = "text-xs text-muted-foreground";

function FactoryPrice({ asset }: { asset: Asset }) {
  const price = asset.vehicle?.factoryPrice ?? null;
  if (price === null) {
    return (
      <span className={muted}>
        {asset.vehicle?.condition === "used" ? "کاربرد ندارد" : "اعلام نشده"}
      </span>
    );
  }
  return <PriceValue asset={{ price, unit: asset.unit }} className="text-sm font-medium" />;
}

function ListingRange({ asset }: { asset: Asset }) {
  const listing = asset.vehicle?.listing;
  if (!listing || asset.price === null) return <span className={muted}>—</span>;
  return (
    <span className="block">
      <span className="block text-sm">
        {formatRange(listing.range.low, listing.range.high, asset.unit)}
      </span>
      <span className={cn("block", muted)}>
        {formatNumber(listing.sampleCount)} آگهی در {formatNumber(listing.periodDays)} روز
      </span>
    </span>
  );
}

/** The band around a used-car estimate; a single figure alone would read as a sale price. */
function EstimateRange({ asset }: { asset: Asset }) {
  const range = asset.vehicle?.estimateRange;
  if (!range || asset.price === null) return <span className={muted}>—</span>;
  return <span className="text-sm">{formatRange(range.low, range.high, asset.unit)}</span>;
}

function Trend({ asset, className }: { asset: Asset; className?: string }) {
  return (
    <Sparkline
      values={getHistory(asset, "1w").map((p) => p.price)}
      {...(className ? { className } : {})}
    />
  );
}

export function PriceTable({
  assets,
  sort,
  dir,
  onSort,
  variant = "default",
  caption = "جدول قیمت‌ها",
}: {
  assets: Asset[];
  sort: SortKey | undefined;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  variant?: TableVariant;
  caption?: string;
}) {
  const ranked = variant === "ranked";
  const vehicle = variant === "vehicle";
  const currency = variant === "currency";

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {/* Desktop: table */}
      <table className="hidden w-full text-sm md:table">
        <caption className="sr-only">{caption} — داده‌های نمایشی</caption>
        <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
          <tr>
            {ranked && (
              <th scope="col" className={cn(th, "w-12")}>
                رتبه
              </th>
            )}
            <SortHeader label="نام" sortKey="name" sort={sort} dir={dir} onSort={onSort} />
            {currency && (
              <th scope="col" className={th}>
                کد ارز
              </th>
            )}
            <SortHeader
              label={vehicle ? "قیمت بازار / ارزش تخمینی" : "قیمت"}
              sortKey="price"
              sort={sort}
              dir={dir}
              onSort={onSort}
            />
            {vehicle && (
              <>
                <th scope="col" className={cn(th, "hidden lg:table-cell")}>
                  قیمت کارخانه
                </th>
                <th scope="col" className={th}>
                  قیمت آگهی‌ها (درخواستی)
                </th>
              </>
            )}
            <SortHeader
              label="تغییر ۲۴ ساعته"
              sortKey="change"
              sort={sort}
              dir={dir}
              onSort={onSort}
            />
            {!vehicle && (
              <th scope="col" className={cn(th, "hidden lg:table-cell")}>
                روند ۷ روز
              </th>
            )}
            <th scope="col" className={th}>
              به‌روزرسانی
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {assets.map((asset) => (
            <tr
              key={asset.id}
              className={cn(
                "transition-colors hover:bg-muted/40",
                asset.status === "unavailable" && "bg-muted/30",
              )}
            >
              {ranked && (
                <td className="px-4 py-3 text-muted-foreground">
                  {asset.rank !== undefined ? formatNumber(asset.rank) : "—"}
                </td>
              )}
              <td className="px-4 py-3">
                <Link
                  to="/asset/$assetId"
                  params={{ assetId: asset.id }}
                  className="group flex items-center gap-3 rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <AssetIcon category={asset.category} />
                  <span className="min-w-0">
                    <span className="block font-semibold group-hover:text-teal-strong">
                      {asset.name}
                    </span>
                    <span className={cn("block", muted)}>
                      {currency ? PRICE_KINDS[asset.priceKind].label : assetSubtitle(asset)}
                    </span>
                  </span>
                </Link>
              </td>
              {currency && (
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground" dir="ltr">
                  {asset.isoCode ?? "—"}
                </td>
              )}
              <td className="px-4 py-3">
                <PriceValue
                  asset={asset}
                  className="text-base"
                  approx={asset.priceKind === "car-used"}
                />
                {vehicle && asset.price !== null && (
                  <span className={cn("block", muted)}>
                    {PRICE_KINDS[asset.priceKind].label}
                    {asset.vehicle?.estimateRange && (
                      <>
                        {" · "}
                        {formatRange(
                          asset.vehicle.estimateRange.low,
                          asset.vehicle.estimateRange.high,
                          asset.unit,
                        )}
                      </>
                    )}
                  </span>
                )}
              </td>
              {vehicle && (
                <>
                  <td className="hidden px-4 py-3 lg:table-cell">
                    <FactoryPrice asset={asset} />
                  </td>
                  <td className="px-4 py-3">
                    <ListingRange asset={asset} />
                  </td>
                </>
              )}
              <td className="px-4 py-3">
                <ChangeBadge value={asset.change} />
              </td>
              {!vehicle && (
                <td className="hidden px-4 py-3 lg:table-cell" dir="ltr">
                  <Trend asset={asset} className="ms-auto" />
                </td>
              )}
              <td className="px-4 py-3">
                <UpdatedAt asset={asset} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile: stacked rows */}
      <ul className="divide-y md:hidden">
        {assets.map((asset) => (
          <li key={asset.id}>
            <Link
              to="/asset/$assetId"
              params={{ assetId: asset.id }}
              className="block px-3 py-3 active:bg-muted/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  <AssetIcon category={asset.category} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {ranked && asset.rank !== undefined && (
                        <span className="me-1.5 text-xs font-normal text-muted-foreground">
                          {formatNumber(asset.rank)}
                        </span>
                      )}
                      {asset.name}
                    </span>
                    <span className={cn("block", !vehicle && "truncate", muted)}>
                      {assetSubtitle(asset)}
                    </span>
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <PriceValue asset={asset} approx={asset.priceKind === "car-used"} />
                  {asset.status === "unavailable" ? (
                    <StatusBadge status="unavailable" />
                  ) : (
                    <ChangeBadge value={asset.change} className="text-xs" />
                  )}
                </span>
              </span>
              {vehicle && asset.price !== null && (
                <span className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs">
                  {asset.vehicle?.condition === "used" ? (
                    <span>
                      <span className="block text-muted-foreground">بازهٔ ارزش تخمینی</span>
                      <EstimateRange asset={asset} />
                    </span>
                  ) : (
                    <span>
                      <span className="block text-muted-foreground">قیمت کارخانه</span>
                      <FactoryPrice asset={asset} />
                    </span>
                  )}
                  <span>
                    <span className="block text-muted-foreground">قیمت آگهی‌ها (درخواستی)</span>
                    <ListingRange asset={asset} />
                  </span>
                </span>
              )}
              {asset.status !== "unavailable" && (
                <span className="mt-1.5 flex items-center justify-between gap-2">
                  {vehicle ? (
                    <span className={muted}>{PRICE_KINDS[asset.priceKind].label}</span>
                  ) : (
                    <span className="flex items-center gap-2" dir="ltr">
                      <Trend asset={asset} className="h-6 w-16" />
                      <span className={muted} dir="rtl">
                        ۷ روز
                      </span>
                    </span>
                  )}
                  <UpdatedAt asset={asset} />
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
