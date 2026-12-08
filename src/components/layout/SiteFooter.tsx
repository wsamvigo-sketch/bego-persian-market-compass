import { Link } from "@tanstack/react-router";

import { Logo } from "@/components/brand/Logo";
import { Container } from "@/components/market/bits";

const linkClass =
  "text-sm text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

export function DemoBanner() {
  return (
    <div role="note" className="bg-gold/20 text-foreground">
      <Container className="py-1.5 text-center text-xs leading-5">
        <strong className="font-semibold">نسخهٔ نمایشی:</strong> همهٔ قیمت‌ها و نمودارها داده‌های
        نمونه‌اند و قیمت واقعی بازار نیستند.
      </Container>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-card">
      <Container className="grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo />
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            هرچی می‌خوای، قیمتش رو بدون! قیمت ارز، طلا و سکه، ارز دیجیتال و خودرو در یک‌جا.
          </p>
        </div>
        <nav aria-label="بازارها">
          <h2 className="mb-3 text-sm font-semibold">بازارها</h2>
          <ul className="space-y-2.5">
            <li>
              <Link to="/crypto" className={linkClass}>
                ارز دیجیتال
              </Link>
            </li>
            <li>
              <Link to="/currencies" className={linkClass}>
                ارز
              </Link>
            </li>
            <li>
              <Link to="/gold" className={linkClass}>
                طلا و سکه
              </Link>
            </li>
            <li>
              <Link to="/cars" className={linkClass}>
                خودرو
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="ابزارها">
          <h2 className="mb-3 text-sm font-semibold">ابزارها</h2>
          <ul className="space-y-2.5">
            <li>
              <Link to="/compare" className={linkClass}>
                مقایسهٔ بازارها
              </Link>
            </li>
            <li>
              <Link to="/calculators" className={linkClass}>
                ماشین‌حساب‌ها
              </Link>
            </li>
            <li>
              <Link to="/history" className={linkClass}>
                تاریخچهٔ قیمت
              </Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="بگوچند">
          <h2 className="mb-3 text-sm font-semibold">بگوچند</h2>
          <ul className="space-y-2.5">
            <li>
              <Link to="/about" className={linkClass}>
                دربارهٔ بگوچند
              </Link>
            </li>
            <li>
              <Link to="/about" hash="sources" className={linkClass}>
                منابع داده
              </Link>
            </li>
            <li>
              <Link to="/about" hash="disclaimer" className={linkClass}>
                سلب مسئولیت
              </Link>
            </li>
          </ul>
        </nav>
      </Container>
      <div className="border-t">
        <Container className="flex flex-col gap-1 py-4 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <span>© بگوچند — begoochand.ir</span>
          <span>قیمت‌ها صرفاً برای اطلاع‌رسانی‌اند و توصیهٔ خرید یا فروش نیستند.</span>
        </Container>
      </div>
    </footer>
  );
}
