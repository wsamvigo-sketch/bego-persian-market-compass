import { createFileRoute } from "@tanstack/react-router";

import { MarketPage } from "@/components/market/MarketPage";
import { mergeTableSearch, parseTableSearch } from "@/lib/market/search-params";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/currencies")({
  validateSearch: parseTableSearch,
  head: () => ({
    meta: pageMeta(
      "قیمت ارز",
      "نرخ ارز در بازار آزاد ایران و نرخ مرجع رسمی؛ هر کدام جدا در بگوچند.",
    ),
  }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MarketPage
      category="currency"
      search={search}
      onSearchChange={(patch) =>
        void navigate({
          to: ".",
          search: (prev) => mergeTableSearch(prev, patch),
          replace: true,
          resetScroll: false,
        })
      }
      note="بازار آزاد ایران و نرخ مرجع رسمی دو بازار جدا هستند و نرخ‌هایشان با هم فرق دارد. هر جدول فقط یکی از آن‌ها را نشان می‌دهد و کنار هر ارز نوشته شده نرخ کدام بازار است."
    />
  );
}
