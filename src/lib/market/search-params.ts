import { isRangeKey } from "./repository";
import type { RangeKey } from "./types";

export type SortKey = "name" | "price" | "change";
export type SortDir = "asc" | "desc";

export interface TableSearch {
  q?: string;
  sort?: SortKey;
  dir?: SortDir;
  g?: string;
  /** Vehicle condition filter. */
  c?: "new" | "used";
  /** Set when the full list is shown instead of the first page. */
  show?: "all";
}

/** Rows shown before «نمایش بیشتر»; keeps a 50-row ranked list quick to scan on phones. */
export const PAGE_SIZE = 25;

/** How many of `total` rows are on screen: the first page, or everything once expanded. */
export function visibleCount(total: number, show: TableSearch["show"]): number {
  return show === "all" ? total : Math.min(total, PAGE_SIZE);
}

export type TableSearchPatch = { [K in keyof TableSearch]?: TableSearch[K] | undefined };

const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

export function parseTableSearch(search: Record<string, unknown>): TableSearch {
  const out: TableSearch = {};
  const q = str(search["q"]);
  if (q) out.q = q;
  const sort = search["sort"];
  if (sort === "name" || sort === "price" || sort === "change") out.sort = sort;
  const dir = search["dir"];
  if (dir === "asc" || dir === "desc") out.dir = dir;
  const g = str(search["g"]);
  if (g) out.g = g;
  const c = search["c"];
  if (c === "new" || c === "used") out.c = c;
  if (search["show"] === "all") out.show = "all";
  return out;
}

export function mergeTableSearch(prev: TableSearch, patch: TableSearchPatch): TableSearch {
  return parseTableSearch({ ...prev, ...patch });
}

export function parseRange(value: unknown): RangeKey | undefined {
  return isRangeKey(value) ? value : undefined;
}

export const parseString = str;
