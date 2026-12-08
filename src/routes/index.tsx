import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Calculator, GitCompareArrows, History, Scale } from "lucide-react";

import {
  AssetIcon,
  CATEGORY_ICON,
  CATEGORY_TONE,
  ChangeBadge,
  Container,
  DemoBadge,
  PriceValue,
  SectionHeading,
  Sparkline,
} from "@/components/market/bits";
import { GlobalSearch } from "@/components/search/GlobalSearch";
import { formatNumber } from "@/lib/format";
import {
  getAllAssets,
  getAssetsByCategory,
  getCategories,
  getHistory,
  getPopularAssets,
} from "@/lib/market/repository";
import type { Asset } from "@/lib/market/types";
import { pageMeta } from "@/lib/seo";
import { cn } from "@/lib/utils";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: pageMeta(
      "هرچی می‌خوای، قیمتش رو بدون!",
      "قیمت ارز، طلا و سکه، ارز دیجیتال و خودرو در ایران؛ ساده و سریع با بگوچند.",
    ),
  }),
  component: Index,
});

const EXAMPLES = [
  { label: "دلار آمریکا", id: "usd" },
  { label: "یورو", id: "eur" },
  { label: "طلای ۱۸ عیار", id: "gold-18" },
  { label: "سکه امامی", id: "coin-emami" },
  { label: "بیت‌کوین", id: "btc" },
  { label: "تتر", id: "usdt" },
];

const chipClass =
  "rounded-full border border-hero-foreground/20 px-3 py-1.5 text-sm text-hero-muted transition-colors hover:border-teal hover:text-hero-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Hero() {
  return (
    <section className="bg-hero text-hero-foreground">
      <Container className="py-10 text-center sm:py-16">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-3xl leading-snug font-extrabold sm:text-5xl sm:leading-tight">
            هرچی می‌خوای، <span className="text-gold">قیمتش رو بدون!</span>
          </h1>
          <p className="mt-3 text-sm leading-7 text-hero-muted sm:text-base">
            ارز، طلا و سکه، ارز دیجیتال و خودرو؛ فقط اسمش را بنویسید.
          </p>
          <div className="mt-6 sm:mt-8">
            <GlobalSearch />
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((e) => (
              <Link
                key={e.id}
                to="/asset/$assetId"
                params={{ assetId: e.id }}
                className={chipClass}
              >
                {e.label}
              </Link>
            ))}
            <Link to="/cars" className={chipClass}>
              قیمت خودرو
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Categories() {
  return (
    <section aria-label="بازارها">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {getCategories().map((c) => {
          const Icon = CATEGORY_ICON[c.key];
          return (
            <Link
              key={c.key}
              to={c.to}
              className="group flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-teal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
            >
              <span
                className={cn(
                  "inline-flex size-11 items-center justify-center rounded-xl",
                  CATEGORY_TONE[c.key],
                )}
              >
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span>
                <span className="flex items-center justify-between gap-2 font-bold sm:text-lg">
                  {c.label}
                  <ArrowLeft
                    className="size-4 text-muted-foreground transition-transform group-hover:-translate-x-1"
                    aria-hidden="true"
                  />
                </span>
                <span className="mt-1 block text-xs leading-6 text-muted-foreground sm:text-sm">
                  {c.description}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function PopularCard({ asset }: { asset: Asset }) {
  return (
    <Link
      to="/asset/$assetId"
      params={{ assetId: asset.id }}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-teal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex items-center gap-2">
        <AssetIcon category={asset.category} className="size-8" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{asset.name}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{asset.symbol}</span>
        </span>
      </span>
      <PriceValue asset={asset} className="text-base sm:text-xl" />
      <span className="flex items-center justify-between gap-2">
        <ChangeBadge value={asset.change} />
        <span dir="ltr">
          <Sparkline values={getHistory(asset, "1w").map((p) => p.price)} className="w-16" />
        </span>
      </span>
    </Link>
  );
}

function Overview() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {getCategories().map((c) => {
        const list = getAssetsByCategory(c.key).filter((a) => a.change !== null);
        const up = list.filter((a) => (a.change ?? 0) > 0).length;
        const down = list.filter((a) => (a.change ?? 0) < 0).length;
        const flat = list.length - up - down;
        const total = list.length || 1;
        return (
          <Link
            key={c.key}
            to={c.to}
            className="rounded-xl border bg-card p-4 transition-colors hover:border-teal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{c.label}</span>
              <span className="text-xs text-muted-foreground">
                {formatNumber(list.length)} دارایی
              </span>
            </div>
            <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span className="bg-positive" style={{ width: `${(up / total) * 100}%` }} />
              <span
                className="bg-muted-foreground/40"
                style={{ width: `${(flat / total) * 100}%` }}
              />
              <span className="bg-negative" style={{ width: `${(down / total) * 100}%` }} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">افزایشی</dt>
                <dd className="mt-0.5 text-base font-semibold text-positive">{formatNumber(up)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">بدون تغییر</dt>
                <dd className="mt-0.5 text-base font-semibold">{formatNumber(flat)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">کاهشی</dt>
                <dd className="mt-0.5 text-base font-semibold text-negative">
                  {formatNumber(down)}
                </dd>
              </div>
            </dl>
          </Link>
        );
      })}
    </div>
  );
}

function MoversList({ title, assets }: { title: string; assets: Asset[] }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <h3 className="border-b px-4 py-3 text-sm font-semibold">{title}</h3>
      <ul className="divide-y">
        {assets.map((asset) => (
          <li key={asset.id}>
            <Link
              to="/asset/$assetId"
              params={{ assetId: asset.id }}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-muted/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="flex min-w-0 items-center gap-3">
                <AssetIcon category={asset.category} className="size-8" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{asset.name}</span>
                  <PriceValue asset={asset} className="text-xs font-normal text-muted-foreground" />
                </span>
              </span>
              <ChangeBadge value={asset.change} pill />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TOOLS = [
  {
    to: "/calculators",
    tab: "convert",
    title: "تبدیل به تومان",
    text: "ارزش هر مقدار ارز، طلا یا رمزارز به تومان.",
    icon: Calculator,
  },
  {
    to: "/calculators",
    tab: "gold",
    title: "محاسبهٔ قیمت طلا",
    text: "قیمت تمام‌شده با اجرت، سود و مالیات.",
    icon: Scale,
  },
  {
    to: "/compare",
    title: "مقایسهٔ بازارها",
    text: "روند دو دارایی را کنار هم ببینید.",
    icon: GitCompareArrows,
  },
  {
    to: "/history",
    title: "تاریخچهٔ قیمت",
    text: "قیمت‌های گذشتهٔ هر دارایی در بازه‌های مختلف.",
    icon: History,
  },
] as const;

function Index() {
  const movers = getAllAssets().filter((a) => a.change !== null && a.change !== 0);
  const gainers = [...movers].sort((a, b) => (b.change ?? 0) - (a.change ?? 0)).slice(0, 5);
  const losers = [...movers].sort((a, b) => (a.change ?? 0) - (b.change ?? 0)).slice(0, 5);

  return (
    <>
      <Hero />
      <Container className="space-y-12 py-8 sm:space-y-14 sm:py-10">
        <Categories />

        <section>
          <SectionHeading title="قیمت‌های پربازدید" action={<DemoBadge />} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {getPopularAssets().map((a) => (
              <PopularCard key={a.id} asset={a} />
            ))}
          </div>
        </section>

        <section>
          <SectionHeading
            title="نمای کلی بازار"
            hint="وضعیت امروز هر بازار در یک نگاه"
            action={<DemoBadge />}
          />
          <Overview />
        </section>

        <section>
          <SectionHeading
            title="پرتحرک‌ترین‌ها"
            hint="بیشترین تغییر قیمت در ۲۴ ساعت گذشته"
            action={<DemoBadge />}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <MoversList title="بیشترین رشد" assets={gainers} />
            <MoversList title="بیشترین افت" assets={losers} />
          </div>
        </section>

        <section>
          <SectionHeading title="ابزارهای کاربردی" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TOOLS.map((t) => {
              const className =
                "flex items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-teal focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
              const body = (
                <>
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-teal-strong">
                    <t.icon className="size-5" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-semibold">{t.title}</span>
                    <span className="mt-1 block text-sm leading-6 text-muted-foreground">
                      {t.text}
                    </span>
                  </span>
                </>
              );
              return "tab" in t ? (
                <Link key={t.title} to={t.to} search={{ tab: t.tab }} className={className}>
                  {body}
                </Link>
              ) : (
                <Link key={t.title} to={t.to} className={className}>
                  {body}
                </Link>
              );
            })}
          </div>
        </section>
      </Container>
    </>
  );
}
