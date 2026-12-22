"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Heart, Menu, Search, ShoppingBag, X } from "lucide-react";
import { useCart } from "@/lib/cart/store";
import { useWishlist } from "@/lib/wishlist/store";
import { cn } from "@/lib/utils";
import { SITE } from "@/lib/constants";

/** Free-text product search — GET form to /products?q=… */
export function HeaderSearch({ className }: { className?: string }) {
  return (
    <form
      action="/products"
      method="get"
      role="search"
      className={cn("relative", className)}
    >
      <input
        type="search"
        name="q"
        placeholder="ابحث عن منتج..."
        maxLength={60}
        suppressHydrationWarning
        className="h-10 w-full rounded-lg border border-line bg-surface/60 pe-10 ps-4 text-sm outline-none transition-colors placeholder:text-muted focus:border-brand-line focus:bg-white"
        aria-label="البحث في المنتجات"
      />
      <button
        type="submit"
        className="absolute end-1 top-1 grid size-8 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:text-brand-ink"
        aria-label="ابحث"
      >
        <Search className="size-4.5" aria-hidden />
      </button>
    </form>
  );
}

const NAV_LINKS = [
  { href: "/", label: "الرئيسية" },
  { href: "/products", label: "المنتجات" },
  { href: "/products?discount=1", label: "العروض" },
  { href: "/track", label: "تتبع طلبك" },
  { href: "/#contact", label: "تواصل معنا" },
];

export function Header() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { count } = useCart();
  const { count: wishlistCount } = useWishlist();
  const [menuOpen, setMenuOpen] = useState(false);

  // Current location INCLUDING query params, so /products and
  // /products?discount=1 each highlight only their own nav link.
  const query = searchParams.toString();
  const currentPath = query ? `${pathname}?${query}` : pathname;

  function isLinkActive(href: string) {
    if (href === "/") return pathname === "/";
    if (href === "/#contact") return false;
    return href === currentPath;
  }

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, searchParams]);

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    if (!menuOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        {/* Logo (right in RTL) */}
        <Link
          href="/"
          className="flex shrink-0 items-center"
          aria-label={`${SITE.name} — الرئيسية`}
        >
          <Image
            src="/bitora-mark-v2.png"
            alt={`شعار ${SITE.name}`}
            width={44}
            height={44}
            className="size-10 rounded-lg object-contain"
            loading="eager"
          />
          <span className="ms-2 text-xl font-extrabold tracking-tight text-ink">
            {SITE.name}
          </span>
        </Link>

        {/* Center navigation (desktop) */}
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label="التنقل الرئيسي"
        >
          {NAV_LINKS.map((link) => {
            const active = isLinkActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-brand-soft text-brand-ink"
                    : "text-ink/70 hover:bg-surface hover:text-ink"
                )}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Search (desktop) */}
        <HeaderSearch className="hidden w-56 lg:block" />

        {/* Actions (cart on the left in RTL) */}
        <div className="flex items-center gap-1.5">
          <Link
            href="/wishlist"
            className="relative grid size-10 place-items-center rounded-lg text-ink/70 transition-colors hover:bg-surface hover:text-ink"
            aria-label={`المفضلة (${wishlistCount} منتج)`}
          >
            <Heart
              className={cn("size-5", wishlistCount > 0 && "fill-current text-danger")}
              aria-hidden
            />
            {wishlistCount > 0 ? (
              <span
                className="absolute -top-0.5 -end-0.5 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-white"
                aria-hidden
              >
                {wishlistCount > 99 ? "99+" : wishlistCount}
              </span>
            ) : null}
          </Link>

          <Link
            href="/cart"
            className="relative grid size-10 place-items-center rounded-lg text-ink/70 transition-colors hover:bg-surface hover:text-ink"
            aria-label={`السلة (${count} قطعة)`}
          >
            <ShoppingBag className="size-5" aria-hidden />
            {count > 0 ? (
              <span
                className="absolute -top-0.5 -end-0.5 grid min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold leading-5 text-ink"
                aria-hidden
              >
                {count > 99 ? "99+" : count}
              </span>
            ) : null}
          </Link>

          <Link
            href="/products"
            className="hidden h-10 items-center rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong sm:inline-flex"
          >
            تسوق الآن
          </Link>

          <button
            type="button"
            className="grid size-10 place-items-center rounded-lg text-ink/70 transition-colors hover:bg-surface hover:text-ink md:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
          >
            {menuOpen ? (
              <X className="size-5" aria-hidden />
            ) : (
              <Menu className="size-5" aria-hidden />
            )}
          </button>
        </div>
      </div>

      {/* Search (mobile — only on the products page) */}
      {pathname.startsWith("/products") ? (
        <div className="container-page pb-2.5 lg:hidden">
          <HeaderSearch />
        </div>
      ) : null}

      {/* Mobile drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-ink/30"
            onClick={() => setMenuOpen(false)}
            aria-hidden
          />
          <nav
            className="absolute inset-y-0 end-0 flex w-72 max-w-[85vw] flex-col gap-1 border-s border-line bg-white p-5 shadow-card-hover"
            aria-label="قائمة الجوال"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Image
                  src="/bitora-mark-v2.png"
                  alt={SITE.name}
                  width={40}
                  height={40}
                  className="size-10 rounded-lg object-contain"
                />
                <span className="text-lg font-extrabold tracking-tight text-ink">
                  {SITE.name}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                aria-label="إغلاق القائمة"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>

            {NAV_LINKS.map((link) => {
              const active = isLinkActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "rounded-lg px-4 py-3 text-base font-medium transition-colors",
                    active
                      ? "bg-brand-soft text-brand-ink"
                      : "text-ink/80 hover:bg-surface hover:text-ink"
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  {link.label}
                </Link>
              );
            })}

            <Link
              href="/cart"
              className="flex items-center justify-between rounded-lg px-4 py-3 text-base font-medium text-ink/80 transition-colors hover:bg-surface hover:text-ink"
            >
              السلة
              {count > 0 ? (
                <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-bold text-ink">
                  {count}
                </span>
              ) : null}
            </Link>

            <Link
              href="/products"
              className="mt-3 inline-flex h-12 items-center justify-center rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              تسوق الآن
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
