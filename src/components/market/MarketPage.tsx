import { Info, Search, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatNumber, normalizeFa } from "@/lib/format";
import { getAssetsByCategory, getCategory } from "@/lib/market/repository";
import { PAGE_SIZE, visibleCount } from "@/lib/market/search-params";
import type { SortDir, SortKey, TableSearch, TableSearchPatch } from "@/lib/market/search-params";
import { PRICE_KINDS } from "@/lib/market/types";
import type { Asset, CategoryGroup, CategoryKey } from "@/lib/market/types";

import { Container, DemoBadge, KindBadge, PageHeader, Segmented, UpdatedAt } from "./bits";
import { PriceTable, sortAssets, type TableVariant } from "./PriceTable";

const SORT_OPTIONS: { value: string; label: string; sort?: SortKey; dir?: SortDir }[] = [
  { value: "default", label: "ترتیب پیش‌فرض" },
  { value: "price-desc", label: "گران‌ترین", sort: "price", dir: "desc" },
  { value: "price-asc", label: "ارزان‌ترین", sort: "price", dir: "asc" },
  { value: "change-desc", label: "بیشترین رشد", sort: "change", dir: "desc" },
  { value: "change-asc", label: "بیشترین افت", sort: "change", dir: "asc" },
  { value: "name-asc", label: "نام (الف تا ی)", sort: "name", dir: "asc" },
];

const CONDITIONS = [
  { value: "all", label: "صفر و کارکرده" },
  { value: "new", label: "صفر" },
  { value: "used", label: "کارکرده" },
] as const;

function matches(asset: Asset, q: string): boolean {
  return [
    asset.name,
    asset.symbol,
    asset.nameEn ?? "",
    asset.isoCode ?? "",
    PRICE_KINDS[asset.priceKind].label,
    ...asset.keywords,
  ].some((t) => normalizeFa(t).includes(q));
}

/** The most recently refreshed fresh row of a section; falls back to its first row. */
function latest(rows: Asset[]): Asset {
  const fresh = rows.filter((a) => a.status === "ok");
  return (fresh.length > 0 ? fresh : rows).reduce((a, b) => (a.updatedAt >= b.updatedAt ? a : b));
}

export function MarketPage({
  category,
  search,
  onSearchChange,
  note,
}: {
  category: CategoryKey;
  search: TableSearch;
  onSearchChange: (patch: TableSearchPatch) => void;
  note?: string;
}) {
  const info = getCategory(category);
  const [text, setText] = useState(search.q ?? "");
  const dir: SortDir = search.dir ?? "desc";
  const group = info.groups.some((g) => g.key === search.g) ? (search.g ?? "all") : "all";
  const condition = category === "car" ? (search.c ?? "all") : "all";
  const variant: TableVariant =
    category === "crypto"
      ? "ranked"
      : category === "car"
        ? "vehicle"
        : category === "currency"
          ? "currency"
          : "default";
  const all = getAssetsByCategory(category);

  const q = normalizeFa(search.q ?? "");
  const filtered = all.filter((a) => {
    if (group !== "all" && a.group !== group) return false;
    if (condition !== "all" && a.vehicle?.condition !== condition) return false;
    return !q || matches(a, q);
  });
  const rows = sortAssets(filtered, search.sort, dir);

  // Markets whose groups are different kinds of price are never merged into one table.
  const separated = category === "currency";
  const sections: { group?: CategoryGroup; rows: Asset[] }[] = separated
    ? info.groups
        .map((g) => ({ group: g, rows: rows.filter((a) => a.group === g.key) }))
        .filter((s) => s.rows.length > 0)
    : [{ rows }];
  const shown = separated ? rows.length : visibleCount(rows.length, search.show);
  const canPage = !separated && rows.length > PAGE_SIZE;
  const filtersOn = q !== "" || group !== "all" || condition !== "all";

  const updateText = (value: string) => {
    setText(value);
    onSearchChange({ q: value.trim() === "" ? undefined : value });
  };

  const onSort = (key: SortKey) => {
    if (search.sort !== key) onSearchChange({ sort: key, dir: key === "name" ? "asc" : "desc" });
    else if (dir === (key === "name" ? "asc" : "desc"))
      onSearchChange({ dir: key === "name" ? "desc" : "asc" });
    else onSearchChange({ sort: undefined, dir: undefined });
  };

  const sortValue = search.sort
    ? (SORT_OPTIONS.find((o) => o.sort === search.sort && o.dir === dir)?.value ?? "default")
    : "default";

  return (
    <>
      <PageHeader title={`قیمت ${info.label}`} description={info.description} />
      <Container className="py-6">
        {note && (
          <div className="mb-4 flex gap-2 rounded-xl border bg-card p-3 text-sm leading-7 text-muted-foreground">
            <Info className="mt-1.5 size-4 shrink-0 text-teal-strong" aria-hidden="true" />
            <p>{note}</p>
          </div>
        )}

        {info.listSize !== undefined && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gold/50 bg-gold/10 p-3 text-sm leading-7">
            <DemoBadge />
            <p className="min-w-0">
              این فهرست برای {formatNumber(info.listSize)} ارز آماده است؛ فعلاً فقط{" "}
              {formatNumber(all.length)} ارز نمونه در آن هست. قیمت‌ها، رتبه‌ها و نمودارها واقعی
              نیستند.
            </p>
          </div>
        )}

        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex w-full items-center gap-2 lg:max-w-sm">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={text}
                onChange={(e) => updateText(e.target.value)}
                placeholder={`جستجو در ${info.label}…`}
                aria-label={`جستجو در ${info.label}`}
                className="h-11 bg-card ps-9 pe-9"
              />
              {text && (
                <button
                  type="button"
                  onClick={() => updateText("")}
                  aria-label="پاک کردن جستجو"
                  className="absolute end-2 top-1/2 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <div className="shrink-0 md:hidden">
              <Select
                value={sortValue}
                onValueChange={(v) => {
                  const o = SORT_OPTIONS.find((x) => x.value === v);
                  onSearchChange({ sort: o?.sort, dir: o?.dir });
                }}
              >
                <SelectTrigger className="h-11 w-36 bg-card" aria-label="مرتب‌سازی">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            {category === "car" && (
              <Segmented
                label="وضعیت خودرو"
                value={condition}
                onChange={(c) => onSearchChange({ c: c === "all" ? undefined : c })}
                options={CONDITIONS}
              />
            )}
            {info.groups.length > 0 && (
              <Segmented
                label="دسته‌بندی"
                value={group}
                onChange={(g) => onSearchChange({ g: g === "all" ? undefined : g })}
                options={[
                  { value: "all", label: "همه" },
                  ...info.groups.map((g) => ({ value: g.key, label: g.label })),
                ]}
              />
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card p-10 text-center">
            <p className="font-medium">موردی پیدا نشد</p>
            <p className="mt-1 text-sm text-muted-foreground">
              عبارت جستجو یا فیلتر را تغییر دهید.
            </p>
            {filtersOn && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setText("");
                  onSearchChange({ q: undefined, g: undefined, c: undefined });
                }}
              >
                پاک کردن فیلترها
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {sections.map((section) => {
              const first = section.rows[0];
              return (
                <section key={section.group?.key ?? "all"}>
                  {section.group && first && (
                    <div className="mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold">{section.group.label}</h2>
                        <KindBadge kind={first.priceKind} />
                      </div>
                      {section.group.description && (
                        <p className="mt-1 text-sm leading-7 text-muted-foreground">
                          {section.group.description}
                        </p>
                      )}
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                        <span>واحد: {first.unit}</span>
                        <span aria-hidden="true">·</span>
                        <span>منبع: {first.source}</span>
                        <span aria-hidden="true">·</span>
                        <span>آخرین به‌روزرسانی:</span>
                        <UpdatedAt asset={latest(section.rows)} />
                      </p>
                    </div>
                  )}
                  <PriceTable
                    assets={section.rows.slice(0, shown)}
                    sort={search.sort}
                    dir={dir}
                    onSort={onSort}
                    variant={variant}
                    caption={`قیمت ${section.group?.label ?? info.label}`}
                  />
                </section>
              );
            })}
          </div>
        )}

        {canPage && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <p className="text-xs text-muted-foreground">
              {formatNumber(shown)} مورد از {formatNumber(rows.length)} مورد
            </p>
            {shown < rows.length ? (
              <Button variant="outline" onClick={() => onSearchChange({ show: "all" })}>
                نمایش {formatNumber(rows.length - shown)} مورد دیگر
              </Button>
            ) : (
              <Button variant="outline" onClick={() => onSearchChange({ show: undefined })}>
                نمایش کمتر
              </Button>
            )}
          </div>
        )}

        <p className="mt-3 text-xs leading-6 text-muted-foreground">
          {formatNumber(rows.length)} مورد · همهٔ قیمت‌ها، زمان‌ها و نمودارهای این صفحه نمونه‌اند و
          اطلاعات واقعی بازار نیستند. برچسب «قدیمی» یعنی مدتی است قیمت تازه‌ای نرسیده و «ناموجود»
          یعنی قیمتی برای نمایش نیست.
        </p>
      </Container>
    </>
  );
}
