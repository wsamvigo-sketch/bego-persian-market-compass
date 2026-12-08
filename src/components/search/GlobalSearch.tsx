import { useNavigate } from "@tanstack/react-router";
import { Search, SearchX, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import {
  AssetIcon,
  assetSubtitle,
  CATEGORY_ICON,
  CATEGORY_TONE,
  PriceValue,
  StatusBadge,
} from "@/components/market/bits";
import {
  getCategories,
  getCategory,
  getPopularAssets,
  searchAssets,
  searchCategories,
} from "@/lib/market/repository";
import type { Asset, CategoryInfo } from "@/lib/market/types";
import { cn } from "@/lib/utils";

type Item = { kind: "category"; category: CategoryInfo } | { kind: "asset"; asset: Asset };
interface Section {
  key: string;
  label: string;
  items: Item[];
}

/** Results grouped by market; the market holding the best match comes first. */
export function buildSections(query: string): Section[] {
  if (query.trim() === "") {
    return [
      {
        key: "popular",
        label: "جستجوهای پرطرفدار",
        items: getPopularAssets()
          .slice(0, 6)
          .map((asset) => ({ kind: "asset", asset })),
      },
    ];
  }
  const sections: Section[] = [];
  for (const asset of searchAssets(query, 12)) {
    let section = sections.find((s) => s.key === asset.category);
    if (!section) {
      section = { key: asset.category, label: getCategory(asset.category).label, items: [] };
      sections.push(section);
    }
    section.items.push({ kind: "asset", asset });
  }
  const markets = searchCategories(query);
  if (markets.length > 0) {
    sections.push({
      key: "markets",
      label: "بازارها",
      items: markets.map((category) => ({ kind: "category", category })),
    });
  }
  return sections;
}

/**
 * The main price-discovery entry point. "hero" floats its suggestions under the field;
 * "inline" (used inside the search dialog) keeps them always visible.
 */
export function GlobalSearch({
  variant = "hero",
  autoFocus = false,
  onDone,
}: {
  variant?: "hero" | "inline";
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const sections = useMemo(() => buildSections(query), [query]);
  const items = sections.flatMap((s) => s.items);
  const open = variant === "inline" || focused;
  const empty = query.trim() === "";
  const noResults = !empty && items.length === 0;

  const close = () => {
    setQuery("");
    setFocused(false);
    inputRef.current?.blur();
    onDone?.();
  };

  const go = (item: Item | undefined) => {
    if (!item) return;
    close();
    if (item.kind === "category") void navigate({ to: item.category.to });
    else void navigate({ to: "/asset/$assetId", params: { assetId: item.asset.id } });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocused(true);
      setActive((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(items[active]);
    } else if (e.key === "Escape" && variant === "hero") {
      setFocused(false);
    }
  };

  let index = -1;

  return (
    <div className="relative w-full text-start">
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
          aria-label="جستجوی قیمت"
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setFocused(true);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          placeholder="مثلاً دلار، سکه امامی، بیت‌کوین، پژو ۲۰۷…"
          className={cn(
            "w-full rounded-xl border bg-card ps-12 pe-12 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/60",
            variant === "hero" ? "h-14 border-transparent shadow-sm sm:h-16 sm:text-lg" : "h-12",
          )}
        />
        {!empty && (
          <button
            type="button"
            aria-label="پاک کردن جستجو"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              setActive(0);
              inputRef.current?.focus();
            }}
            className="absolute end-2 top-1/2 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      {open && (
        <div
          className={cn(
            "overflow-hidden rounded-xl border bg-popover text-popover-foreground",
            variant === "hero" ? "absolute inset-x-0 top-full z-30 mt-2 shadow-lg" : "mt-3",
          )}
        >
          {noResults ? (
            <div className="px-4 py-6 text-center" onMouseDown={(e) => e.preventDefault()}>
              <SearchX className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
              <p className="mt-2 font-semibold" role="status">
                برای «{query.trim()}» چیزی پیدا نشد
              </p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                نام کوتاه‌تر یا نماد را امتحان کنید (مثل «دلار» یا BTC)، یا از یکی از بازارها شروع
                کنید:
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {getCategories().map((c) => {
                  const Icon = CATEGORY_ICON[c.key];
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => go({ kind: "category", category: c })}
                      className="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:border-teal hover:bg-muted"
                    >
                      <span
                        className={cn(
                          "inline-flex size-8 shrink-0 items-center justify-center rounded-md",
                          CATEGORY_TONE[c.key],
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <ul
              id={listId}
              role="listbox"
              aria-label="پیشنهادهای جستجو"
              className="max-h-[min(26rem,60vh)] overflow-y-auto overscroll-contain pb-1"
            >
              {sections.map((section) => (
                <li key={section.key} role="presentation">
                  <p className="sticky top-0 z-10 border-b bg-popover px-4 py-2 text-xs font-medium text-muted-foreground">
                    {section.label}
                  </p>
                  <ul role="group" aria-label={section.label}>
                    {section.items.map((item) => {
                      index += 1;
                      const i = index;
                      const Icon =
                        item.kind === "category" ? CATEGORY_ICON[item.category.key] : null;
                      return (
                        <li
                          key={item.kind === "category" ? `c-${item.category.key}` : item.asset.id}
                          id={`${listId}-${i}`}
                          role="option"
                          aria-selected={i === active}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => go(item)}
                          className={cn(
                            "grid min-h-14 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2",
                            i === active && "bg-muted",
                          )}
                        >
                          {item.kind === "category" ? (
                            <>
                              <span className="flex min-w-0 items-center gap-3">
                                <span
                                  className={cn(
                                    "inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
                                    CATEGORY_TONE[item.category.key],
                                  )}
                                >
                                  {Icon && <Icon className="size-5" aria-hidden="true" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold">
                                    همهٔ قیمت‌های {item.category.label}
                                  </span>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {item.category.description}
                                  </span>
                                </span>
                              </span>
                              <span className="text-xs text-muted-foreground">فهرست</span>
                            </>
                          ) : (
                            <>
                              <span className="flex min-w-0 items-center gap-3">
                                <AssetIcon category={item.asset.category} />
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold">
                                    {item.asset.name}
                                  </span>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {assetSubtitle(item.asset)}
                                  </span>
                                </span>
                              </span>
                              <span className="flex flex-col items-end gap-0.5">
                                <PriceValue asset={item.asset} className="text-sm" />
                                {item.asset.status !== "ok" && (
                                  <StatusBadge status={item.asset.status} />
                                )}
                              </span>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">
            ارقام پیشنهادها نمونه‌اند و قیمت واقعی نیستند.
          </p>
        </div>
      )}
    </div>
  );
}
