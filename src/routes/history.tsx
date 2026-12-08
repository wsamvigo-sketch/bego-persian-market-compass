import { createFileRoute, Link } from "@tanstack/react-router";

import { AssetSelect } from "@/components/market/AssetSelect";
import { ChangeBadge, Container, DemoBadge, PageHeader, Segmented } from "@/components/market/bits";
import { SeriesChart } from "@/components/market/SeriesChart";
import { formatCompact, formatFullDate, formatNumber, formatTime } from "@/lib/format";
import { getAsset, getHistory, RANGES, seriesChange } from "@/lib/market/repository";
import { parseRange, parseString } from "@/lib/market/search-params";
import type { RangeKey } from "@/lib/market/types";
import { pageMeta } from "@/lib/seo";

interface HistorySearch {
  asset?: string;
  range?: RangeKey;
}

function parseSearch(search: Record<string, unknown>): HistorySearch {
  const out: HistorySearch = {};
  const asset = parseString(search["asset"]);
  if (asset) out.asset = asset;
  const range = parseRange(search["range"]);
  if (range) out.range = range;
  return out;
}

export const Route = createFileRoute("/history")({
  validateSearch: parseSearch,
  head: () => ({
    meta: pageMeta(
      "تاریخچهٔ قیمت",
      "قیمت‌های گذشتهٔ ارز، طلا، سکه، ارز دیجیتال و خودرو در بازه‌های مختلف.",
    ),
  }),
  component: HistoryPage,
});

function HistoryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const asset = getAsset(search.asset ?? "") ?? getAsset("usd")!;
  const range = search.range ?? "1m";
  const update = (patch: HistorySearch) =>
    void navigate({
      to: ".",
      search: (prev) => parseSearch({ ...prev, ...patch }),
      replace: true,
      resetScroll: false,
    });

  const history = getHistory(asset, range);
  const rows = history
    .map((p, i) => {
      const prev = history[i - 1];
      return { ...p, change: prev ? ((p.price - prev.price) / prev.price) * 100 : null };
    })
    .reverse()
    .slice(0, 30);
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? "";
  const intraday = range === "1d" || range === "1w";

  return (
    <>
      <PageHeader
        title="تاریخچهٔ قیمت"
        description="یک دارایی و بازهٔ زمانی انتخاب کنید تا قیمت‌های گذشته‌اش را ببینید."
      />
      <Container className="space-y-4 py-6">
        <div className="grid gap-3 md:grid-cols-[minmax(0,20rem)_auto] md:items-end md:justify-between">
          <div>
            <p className="mb-1.5 text-sm font-medium">دارایی</p>
            <AssetSelect label="دارایی" value={asset.id} onChange={(id) => update({ asset: id })} />
          </div>
          <Segmented
            label="بازهٔ زمانی"
            value={range}
            onChange={(r) => update({ range: r })}
            options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
          />
        </div>

        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card p-10 text-center">
            <p className="font-medium">تاریخچه‌ای برای {asset.name} در دسترس نیست</p>
            <p className="mt-1 text-sm text-muted-foreground">دارایی دیگری را انتخاب کنید.</p>
          </div>
        ) : (
          <>
            <section className="rounded-xl border bg-card p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <Link
                  to="/asset/$assetId"
                  params={{ assetId: asset.id }}
                  className="font-semibold hover:text-teal-strong"
                >
                  {asset.name}
                </Link>
                <span className="text-muted-foreground">· تغییر در {rangeLabel}:</span>
                <ChangeBadge value={seriesChange(history)} />
                <DemoBadge className="ms-auto" label="نمودار نمایشی" />
              </div>
              <SeriesChart
                data={history.map((p) => ({ t: p.t, price: p.price }))}
                series={[{ key: "price", label: asset.name, color: "var(--chart-1)" }]}
                range={range}
                filled
                formatValue={(v) => `${formatNumber(v)} ${asset.unit}`}
                formatAxis={formatCompact}
              />
            </section>

            <section className="overflow-hidden rounded-xl border bg-card">
              <table className="w-full text-sm">
                <caption className="sr-only">جدول تاریخچهٔ قیمت — داده‌های نمایشی</caption>
                <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                      {intraday ? "تاریخ و ساعت" : "تاریخ"}
                    </th>
                    <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                      قیمت ({asset.unit})
                    </th>
                    <th scope="col" className="px-3 py-3 text-start font-medium sm:px-4">
                      تغییر
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((row) => (
                    <tr key={row.t}>
                      <td
                        className="px-3 py-2.5 text-muted-foreground sm:px-4"
                        suppressHydrationWarning
                      >
                        {formatFullDate(row.t)}
                        {intraday ? `، ${formatTime(row.t)}` : ""}
                      </td>
                      <td className="px-3 py-2.5 font-medium sm:px-4">{formatNumber(row.price)}</td>
                      <td className="px-3 py-2.5 sm:px-4">
                        <ChangeBadge value={row.change} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <p className="text-xs text-muted-foreground">
              حداکثر ۳۰ ردیف آخر نمایش داده می‌شود. همهٔ ارقام نمونه‌اند و قیمت واقعی نیستند.
            </p>
          </>
        )}
      </Container>
    </>
  );
}
