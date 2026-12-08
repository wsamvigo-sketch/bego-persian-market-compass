import { Link } from "@tanstack/react-router";
import { Menu, Moon, Search, Sun } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/brand/Logo";
import { Container } from "@/components/market/bits";
import { GlobalSearch } from "@/components/search/GlobalSearch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const THEME_STORAGE_KEY = "begochand-theme";

export const NAV_ITEMS = [
  { to: "/crypto", label: "ارز دیجیتال" },
  { to: "/currencies", label: "ارز" },
  { to: "/gold", label: "طلا و سکه" },
  { to: "/cars", label: "خودرو" },
  { to: "/compare", label: "مقایسه" },
  { to: "/calculators", label: "ماشین‌حساب" },
  { to: "/history", label: "تاریخچه" },
] as const;

function toggleTheme() {
  const root = document.documentElement;
  const dark = !root.classList.contains("dark");
  root.classList.toggle("dark", dark);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // Private mode: the choice simply lasts for this visit.
  }
}

export function ThemeToggle() {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      aria-label="تغییر پوستهٔ روشن و تاریک"
    >
      <Moon className="size-5 dark:hidden" aria-hidden="true" />
      <Sun className="hidden size-5 dark:block" aria-hidden="true" />
    </Button>
  );
}

export function SiteHeader() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur-sm">
      <Container className="flex h-16 items-center gap-2">
        <Link
          to="/"
          aria-label="بگوچند — صفحهٔ اصلی"
          className="rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Logo />
        </Link>

        <nav aria-label="ناوبری اصلی" className="ms-6 hidden items-center gap-1 lg:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              activeProps={{ className: "bg-muted text-foreground" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-1">
          <Button
            variant="outline"
            onClick={() => setSearchOpen(true)}
            className="hidden h-10 gap-2 bg-background text-muted-foreground sm:inline-flex"
          >
            <Search className="size-4" aria-hidden="true" />
            جستجوی قیمت
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSearchOpen(true)}
            aria-label="جستجوی قیمت"
            className="sm:hidden"
          >
            <Search className="size-5" aria-hidden="true" />
          </Button>
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMenuOpen(true)}
            aria-label="باز کردن فهرست"
            className="lg:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </Container>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="top-4 max-w-xl translate-y-0 gap-3 p-4 sm:top-24 sm:p-6">
          <DialogHeader>
            <DialogTitle>جستجوی قیمت</DialogTitle>
            <DialogDescription>
              نام ارز، طلا، سکه، ارز دیجیتال یا خودرو را بنویسید.
            </DialogDescription>
          </DialogHeader>
          <GlobalSearch variant="inline" autoFocus onDone={() => setSearchOpen(false)} />
        </DialogContent>
      </Dialog>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="right" className="w-72">
          <SheetHeader>
            <SheetTitle>
              <Logo />
            </SheetTitle>
            <SheetDescription>هرچی می‌خوای، قیمتش رو بدون!</SheetDescription>
          </SheetHeader>
          <nav aria-label="فهرست" className="mt-6 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className="rounded-md px-3 py-3 text-base font-medium text-foreground hover:bg-muted"
                activeProps={{ className: "bg-muted text-teal-strong" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}
