import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeftRight } from "lucide-react";

import { AssetSelect } from "@/components/market/AssetSelect";
import {
  AssetIcon,
  ChangeBadge,
  Container,
  DemoBadge,
  PageHeader,
  PriceValue,
  Segmented,
  UpdatedAt,
} from "@/components/market/bits";
import { SeriesChart, type ChartRow } from "@/components/market/SeriesChart";
import { Button } from "@/components/ui/button";
import { formatNumber, formatPercent } from "@/lib/format";
import { getAsset, getHistory, RANGES, seriesChange } from "@/lib/market/repository";
import { parseRange, parseString } from "@/lib/market/search-params";
import type { Asset, RangeKey } from "@/lib/market/types";
import { pageMeta } from "@/lib/seo";

interface CompareSearch {
  a?: string;
  b?: string;
  range?: RangeKey;
}

function parseSearch(search: Record<string, unknown>): CompareSearch {
  const out: CompareSearch = {};
  const a = parseString(search["a"]);
  if (a) out.a = a;
  const b = parseString(search["b"]);
  if (b) out.b = b;
  const range = parseRange(search["range"]);
  if (range) out.range = range;
  return out;
}

export const Route = createFileRoute("/compare")({
  validateSearch: parseSearch,
  head: () => ({
    meta: pageMeta("مقایسهٔ بازارها", "قیمت و روند دو دارایی را در بگوچند کنار هم مقایسه کنید."),
  }),
  component: ComparePage,
});

function Summary({ asset, color }: { asset: Asset; color: string }) {
  return (
    <Link
      to="/asset/$assetId"
      params={{ assetId: asset.id }}
      className="block rounded-xl border bg-card p-4 transition-colors hover:border-teal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center gap-3">
        <AssetIcon category={asset.category} />
        <span className="min-w-0">
          <span className="flex items-center gap-2 font-semibold">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
              aria-hidden="true"
            />
            <span className="truncate">{asset.name}</span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">{asset.symbol}</span>
        </span>
      </span>
      <span className="mt-3 flex items-end justify-between gap-2">
        <PriceValue asset={asset} className="text-xl" />
        <ChangeBadge value={asset.change} pill />
      </span>
    </Link>
  );
}

function ComparePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const a = getAsset(search.a ?? "") ?? getAsset("usd")!;
  const b = getAsset(search.b ?? "") ?? getAsset(a.id === "eur" ? "usd" : "eur")!;
  const range = search.range ?? "1m";
  const update = (patch: CompareSearch) =>
    void navigate({
      to: ".",
      search: (prev) => parseSearch({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    });

  const ha = getHistory(a, range);
  const hb = getHistory(b, range);
  const baseA = ha[0]?.price;
  const baseB = hb[0]?.price;
  const rows: ChartRow[] =
    baseA && baseB
      ? ha.map((p, i) => ({
          t: p.t,
          a: (p.price / baseA - 1) * 100,
          b: ((hb[i]?.price ?? baseB) / baseB - 1) * 100,
        }))
      : [];
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? "";
  const colorA = "var(--chart-1)";
  const colorB = "var(--chart-2)";
  const stat = (h: typeof ha, fn: (v: number[]) => number, asset: Asset) =>
    h.length ? `${formatNumber(fn(h.map((p) => p.price)))} ${asset.unit}` : "—";

  const table: { label: string; a: React.ReactNode; b: React.ReactNode }[] = [
    { label: "قیمت", a: <PriceValue asset={a} />, b: <PriceValue asset={b} /> },
    {
      label: "تغییر ۲۴ ساعته",
      a: <ChangeBadge value={a.change} />,
      b: <ChangeBadge value={b.change} />,
    },
    {
      label: `تغییر در ${rangeLabel}`,
      a: <ChangeBadge value={seriesChange(ha)} />,
      b: <ChangeBadge value={seriesChange(hb)} />,
    },
    {
      label: `بیشترین (${rangeLabel})`,
      a: stat(ha, (v) => Math.max(...v), a),
      b: stat(hb, (v) => Math.max(...v), b),
    },
    {
      label: `کمترین (${rangeLabel})`,
      a: stat(ha, (v) => Math.min(...v), a),
      b: stat(hb, (v) => Math.min(...v), b),
    },
    { label: "به‌روزرسانی", a: <UpdatedAt asset={a} />, b: <UpdatedAt asset={b} /> },
  ];

  return (
    <>
      <PageHeader
        title="مقایسهٔ بازارها"
        description="دو دارایی را انتخاب کنید تا قیمت و روندشان را کنار هم ببینید."
      />
      <Container className="space-y-4 py-6">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div>
            <p className="mb-1.5 text-sm font-medium">دارایی اول</p>
            <AssetSelect label="دارایی اول" value={a.id} onChange={(id) => update({ a: id })} />
          </div>
          <Button
            variant="outline"
            size="icon"
            className="mx-auto size-11"
            aria-label="جابه‌جایی دو دارایی"
            onClick={() => update({ a: b.id, b: a.id })}
          >
            <ArrowLeftRight className="size-4" aria-hidden="true" />
          </Button>
          <div>
            <p className="mb-1.5 text-sm font-medium">دارایی دوم</p>
            <AssetSelect label="دارایی دوم" value={b.id} onChange={(id) => update({ b: id })} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Summary asset={a} color={colorA} />
          <Summary asset={b} color={colorB} />
        </div>

        <section className="rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">روند درصدی</h2>
              <DemoBadge label="نمودار نمایشی" />
            </div>
            <Segmented
              label="بازهٔ زمانی"
              value={range}
              onChange={(r) => update({ range: r })}
              options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
            />
          </div>
          <div className="p-4">
            {rows.length === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-lg bg-muted px-4 text-center text-sm text-muted-foreground">
                برای یکی از این دو دارایی قیمتی در دسترس نیست و نمودار مقایسه ساخته نمی‌شود.
              </div>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  هر دو خط از صفر شروع می‌شوند و درصد تغییر نسبت به ابتدای بازه را نشان می‌دهند.
                </p>
                <SeriesChart
                  data={rows}
                  series={[
                    { key: "a", label: a.name, color: colorA },
                    { key: "b", label: b.name, color: colorB },
                  ]}
                  range={range}
                  formatValue={(v) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${formatPercent(v)}`}
                  formatAxis={(v) => `${formatNumber(v, 1)}٪`}
                />
              </>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">جدول مقایسه — داده‌های نمایشی</caption>
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                  شاخص
                </th>
                <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                  {a.name}
                </th>
                <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                  {b.name}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {table.map((row) => (
                <tr key={row.label}>
                  <th
                    scope="row"
                    className="px-3 py-3 text-start font-normal text-muted-foreground sm:px-4"
                  >
                    {row.label}
                  </th>
                  <td className="px-3 py-3 sm:px-4">{row.a}</td>
                  <td className="px-3 py-3 sm:px-4">{row.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </Container>
    </>
  );
}
