import { createFileRoute } from "@tanstack/react-router";

import { MarketPage } from "@/components/market/MarketPage";
import { mergeTableSearch, parseTableSearch } from "@/lib/market/search-params";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/crypto")({
  validateSearch: parseTableSearch,
  head: () => ({
    meta: pageMeta("قیمت ارز دیجیتال", "قیمت ۵۰ ارز دیجیتال برتر به ترتیب رتبهٔ بازار در بگوچند."),
  }),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <MarketPage
      category="crypto"
      search={search}
      onSearchChange={(patch) =>
        void navigate({
          to: ".",
          search: (prev) => mergeTableSearch(prev, patch),
          replace: true,
          resetScroll: false,
        })
      }
      note="قیمت‌ها به دلار و در بازار جهانی‌اند. فهرست ۵۰ ارز برتر را به ترتیب ارزش بازار نشان می‌دهد و رتبه‌ها با هر به‌روزرسانی دوباره حساب می‌شوند."
    />
  );
}
