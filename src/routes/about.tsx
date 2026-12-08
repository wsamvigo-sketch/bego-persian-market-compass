import { createFileRoute } from "@tanstack/react-router";

import { Container, PageHeader } from "@/components/market/bits";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: pageMeta(
      "دربارهٔ بگوچند",
      "بگوچند چیست، قیمت‌ها از کجا می‌آیند و چطور باید از آن‌ها استفاده کرد.",
    ),
  }),
  component: About,
});

function About() {
  return (
    <>
      <PageHeader
        title="دربارهٔ بگوچند"
        description="بگوچند برای یک کار ساخته شده است: پیدا کردن سریع و سادهٔ قیمت‌ها در بازارهای ایران."
      />
      <Container className="max-w-3xl space-y-8 py-8 leading-8">
        <section>
          <h2 className="mb-2 text-lg font-bold">بگوچند چیست؟</h2>
          <p className="text-muted-foreground">
            یک مرجع قیمت فارسی برای ارز، طلا و سکه، ارز دیجیتال و خودرو. اسم دارایی را بنویسید و
            قیمتش را ببینید.
          </p>
        </section>
        <section id="sources" className="scroll-mt-24">
          <h2 className="mb-2 text-lg font-bold">منابع داده</h2>
          <p className="text-muted-foreground">
            این نسخه نمایشی است و به هیچ منبع قیمتی وصل نیست؛ همهٔ ارقام نمونه‌اند. در نسخهٔ بعد،
            نام منبع و زمان دریافت هر قیمت کنار همان قیمت نمایش داده می‌شود.
          </p>
        </section>
        <section id="disclaimer" className="scroll-mt-24">
          <h2 className="mb-2 text-lg font-bold">سلب مسئولیت</h2>
          <p className="text-muted-foreground">
            قیمت‌های بگوچند فقط برای اطلاع‌رسانی‌اند و توصیهٔ خرید، فروش یا سرمایه‌گذاری نیستند. پیش
            از هر معامله قیمت را از فروشنده یا صرافی معتبر استعلام کنید.
          </p>
        </section>
      </Container>
    </>
  );
}
