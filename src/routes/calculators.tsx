import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";

import { AssetSelect } from "@/components/market/AssetSelect";
import { ChangeBadge, Container, DemoBadge, PageHeader } from "@/components/market/bits";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { calcGoldPrice, calcProfitLoss, convertToToman } from "@/lib/calculators";
import { formatNumber, parseLocalizedNumber } from "@/lib/format";
import { getAsset, getUsdRate } from "@/lib/market/repository";
import { pageMeta } from "@/lib/seo";

const TABS = ["convert", "gold", "profit"] as const;
type TabKey = (typeof TABS)[number];

function parseSearch(search: Record<string, unknown>): { tab?: TabKey } {
  const tab = TABS.find((t) => t === search["tab"]);
  return tab ? { tab } : {};
}

export const Route = createFileRoute("/calculators")({
  validateSearch: parseSearch,
  head: () => ({
    meta: pageMeta(
      "ماشین‌حساب‌ها",
      "تبدیل ارز و طلا به تومان، محاسبهٔ قیمت تمام‌شدهٔ طلا و سود و زیان در بگوچند.",
    ),
  }),
  component: CalculatorsPage,
});

function NumberField({
  label,
  value,
  onChange,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
}) {
  const id = useId();
  const invalid = value.trim() !== "" && parseLocalizedNumber(value) === null;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid}
          className="h-11 bg-card pe-16"
        />
        {suffix && (
          <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
      {invalid && <p className="mt-1 text-xs text-negative">فقط عدد وارد کنید.</p>}
    </div>
  );
}

function Result({
  label,
  value,
  unit,
  strong,
}: {
  label: string;
  value: number | null;
  unit: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-2.5 last:border-b-0">
      <span className={strong ? "font-semibold" : "text-sm text-muted-foreground"}>{label}</span>
      <span className={strong ? "text-xl font-extrabold" : "font-medium"}>
        {value === null ? "—" : formatNumber(value)}{" "}
        <span className="text-xs font-normal text-muted-foreground">{unit}</span>
      </span>
    </div>
  );
}

function Panel({ form, result }: { form: React.ReactNode; result: React.ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">{form}</div>
      <div className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-semibold">نتیجه</h2>
          <DemoBadge label="بر پایهٔ قیمت نمایشی" />
        </div>
        {result}
      </div>
    </div>
  );
}

function Converter() {
  const [assetId, setAssetId] = useState("usd");
  const [amount, setAmount] = useState("۱");
  const asset = getAsset(assetId);
  const n = parseLocalizedNumber(amount);
  const total =
    asset && asset.price !== null && n !== null
      ? convertToToman(n, asset.price, asset.unit, getUsdRate())
      : null;
  const unitPrice =
    asset && asset.price !== null ? convertToToman(1, asset.price, asset.unit, getUsdRate()) : null;
  return (
    <Panel
      form={
        <>
          <div>
            <p className="mb-1.5 text-sm font-medium">دارایی</p>
            <AssetSelect
              label="دارایی"
              value={assetId}
              onChange={setAssetId}
              filter={(a) => a.price !== null}
            />
          </div>
          <NumberField label="مقدار" value={amount} onChange={setAmount} suffix="واحد" />
        </>
      }
      result={
        <>
          <Result label="ارزش به تومان" value={total} unit="تومان" strong />
          <Result label={`قیمت هر واحد ${asset?.name ?? ""}`} value={unitPrice} unit="تومان" />
          {asset?.unit === "دلار" && (
            <p className="mt-3 text-xs leading-6 text-muted-foreground">
              قیمت این دارایی به دلار است و با نرخ نمایشی دلار بازار آزاد به تومان تبدیل شده است.
            </p>
          )}
        </>
      }
    />
  );
}

function GoldCalculator() {
  const [weight, setWeight] = useState("۱");
  const [price, setPrice] = useState(() => formatNumber(getAsset("gold-18")?.price ?? 0));
  const [wage, setWage] = useState("۱۰");
  const [profit, setProfit] = useState("۷");
  const [tax, setTax] = useState("۱۰");
  const values = [weight, price, wage, profit, tax].map(parseLocalizedNumber);
  const [w, p, wg, pr, tx] = values;
  const r =
    w != null && p != null && wg != null && pr != null && tx != null
      ? calcGoldPrice({
          weightGrams: w,
          pricePerGram: p,
          wagePercent: wg,
          profitPercent: pr,
          taxPercent: tx,
        })
      : null;
  return (
    <Panel
      form={
        <>
          <NumberField label="وزن طلا" value={weight} onChange={setWeight} suffix="گرم" />
          <NumberField
            label="قیمت هر گرم طلای ۱۸ عیار"
            value={price}
            onChange={setPrice}
            suffix="تومان"
          />
          <div className="grid grid-cols-3 gap-3">
            <NumberField label="اجرت ساخت" value={wage} onChange={setWage} suffix="٪" />
            <NumberField label="سود فروشنده" value={profit} onChange={setProfit} suffix="٪" />
            <NumberField label="مالیات" value={tax} onChange={setTax} suffix="٪" />
          </div>
          <p className="text-xs leading-6 text-muted-foreground">
            درصدها پیش‌فرض نمونه‌اند؛ مقدار واقعی را از فاکتور یا فروشنده وارد کنید. مالیات روی اجرت
            و سود حساب می‌شود.
          </p>
        </>
      }
      result={
        <>
          <Result label="قیمت نهایی" value={r?.total ?? null} unit="تومان" strong />
          <Result label="ارزش طلای خام" value={r?.base ?? null} unit="تومان" />
          <Result label="اجرت ساخت" value={r?.wage ?? null} unit="تومان" />
          <Result label="سود فروشنده" value={r?.profit ?? null} unit="تومان" />
          <Result label="مالیات" value={r?.tax ?? null} unit="تومان" />
        </>
      }
    />
  );
}

function ProfitCalculator() {
  const [buy, setBuy] = useState("");
  const [current, setCurrent] = useState("");
  const [qty, setQty] = useState("۱");
  const [b, c, q] = [buy, current, qty].map(parseLocalizedNumber);
  const r = b != null && c != null && q != null ? calcProfitLoss(b, c, q) : null;
  return (
    <Panel
      form={
        <>
          <NumberField label="قیمت خرید هر واحد" value={buy} onChange={setBuy} suffix="تومان" />
          <NumberField
            label="قیمت فعلی هر واحد"
            value={current}
            onChange={setCurrent}
            suffix="تومان"
          />
          <NumberField label="تعداد یا مقدار" value={qty} onChange={setQty} suffix="واحد" />
        </>
      }
      result={
        <>
          <div className="flex items-baseline justify-between gap-3 border-b py-2.5">
            <span className="font-semibold">{r && r.diff < 0 ? "زیان" : "سود"}</span>
            <span className="flex items-center gap-3">
              {r && <ChangeBadge value={r.percent} pill />}
              <span className="text-xl font-extrabold">
                {r ? formatNumber(Math.abs(r.diff)) : "—"}{" "}
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </span>
            </span>
          </div>
          <Result label="مبلغ خرید" value={r?.cost ?? null} unit="تومان" />
          <Result label="ارزش فعلی" value={r?.value ?? null} unit="تومان" />
        </>
      }
    />
  );
}

function CalculatorsPage() {
  const { tab = "convert" } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <>
      <PageHeader
        title="ماشین‌حساب‌ها"
        description="ابزارهای سادهٔ محاسبه بر پایهٔ قیمت‌های بگوچند."
      />
      <Container className="py-6">
        <Tabs
          value={tab}
          onValueChange={(v) =>
            void navigate({
              to: ".",
              search: parseSearch({ tab: v }),
              replace: true,
              resetScroll: false,
            })
          }
        >
          <TabsList className="mb-4 h-auto max-w-full flex-wrap justify-start">
            <TabsTrigger value="convert" className="py-2">
              تبدیل به تومان
            </TabsTrigger>
            <TabsTrigger value="gold" className="py-2">
              قیمت طلا
            </TabsTrigger>
            <TabsTrigger value="profit" className="py-2">
              سود و زیان
            </TabsTrigger>
          </TabsList>
          <TabsContent value="convert">
            <Converter />
          </TabsContent>
          <TabsContent value="gold">
            <GoldCalculator />
          </TabsContent>
          <TabsContent value="profit">
            <ProfitCalculator />
          </TabsContent>
        </Tabs>
      </Container>
    </>
  );
}
