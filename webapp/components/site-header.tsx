"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Award, BookOpen, CalendarClock, GitCompareArrows, GraduationCap, Info } from "lucide-react";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Ngành & CTĐT",
    shortLabel: "Ngành",
    icon: BookOpen,
    match: (pathname: string) =>
      pathname === "/" || pathname.startsWith("/nganh"),
  },
  {
    href: "/thoi-khoa-bieu",
    label: "Xếp TKB",
    shortLabel: "TKB",
    icon: CalendarClock,
    match: (pathname: string) => pathname.startsWith("/thoi-khoa-bieu"),
  },
  {
    href: "/so-sanh",
    label: "So sánh ngành",
    shortLabel: "So sánh",
    icon: GitCompareArrows,
    match: (pathname: string) => pathname.startsWith("/so-sanh"),
  },
  {
    href: "/hoc-bong",
    label: "Học bổng KKHT",
    shortLabel: "Học bổng",
    icon: Award,
    match: (pathname: string) => pathname.startsWith("/hoc-bong"),
  },
  {
    href: "/about",
    label: "Giới thiệu",
    shortLabel: "About",
    icon: Info,
    match: (pathname: string) => pathname.startsWith("/about"),
  },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8102e] sm:gap-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#c8102e] text-white shadow-sm sm:h-10 sm:w-10">
            <GraduationCap className="h-5 w-5" />
          </span>
          <div className="flex flex-col">
            <span className="whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 sm:text-lg">
              HUST Helper
            </span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Tra cứu CTĐT & Học phí ĐH Bách khoa Hà Nội
            </span>
          </div>
        </Link>

        <nav
          aria-label="Điều hướng chính"
          className="flex shrink-0 items-center gap-1 sm:gap-2"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors sm:px-3.5 sm:text-sm ${
                  active
                    ? "bg-[#c8102e] text-white shadow-sm"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
