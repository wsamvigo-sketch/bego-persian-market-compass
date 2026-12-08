import { createFileRoute } from "@tanstack/react-router";

import { MarketPage } from "@/components/market/MarketPage";
import { mergeTableSearch, parseTableSearch } from "@/lib/market/search-params";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/cars")({
  validateSearch: parseTableSearch,
  head: () => ({
    meta: pageMeta(
      "قیمت خودرو",
      "قیمت کارخانه، قیمت بازار صفر، ارزش تخمینی کارکرده و قیمت آگهی‌های خودرو در بگوچند.",
    ),
  }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MarketPage
      category="car"
      search={search}
      onSearchChange={(patch) =>
        void navigate({
          to: ".",
          search: (prev) => mergeTableSearch(prev, patch),
          replace: true,
          resetScroll: false,
        })
      }
      note="برای هر خودرو چند قیمت جدا می‌آید: قیمت کارخانه، قیمت بازار صفر، ارزش تخمینی کارکرده و قیمت آگهی‌ها. قیمت آگهی، قیمتِ درخواستی فروشنده است و قیمت معاملهٔ قطعی نیست."
    />
  );
}
