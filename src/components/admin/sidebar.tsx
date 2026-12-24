"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  ExternalLink,
  LayoutDashboard,
  LayoutList,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PlugZap,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tag,
  Users,
  X,
} from "lucide-react";
import { adminLogoutAction } from "@/actions/admin/auth";
import { NewOrdersBadge } from "@/components/admin/new-orders-badge";
import { cn } from "@/lib/utils";
import { SITE } from "@/lib/constants";

const NAV_ITEMS = [
  { href: "/admin", label: "لوحة التحكم", icon: LayoutDashboard, exact: true },
  { href: "/admin/analytics", label: "التحليلات", icon: Activity, exact: false },
  { href: "/admin/orders", label: "الطلبات", icon: ReceiptText, exact: false, badge: true },
  { href: "/admin/abandoned-carts", label: "السلات المتروكة", icon: ShoppingCart, exact: false },
  { href: "/admin/customers", label: "العملاء", icon: Users, exact: false },
  { href: "/admin/products", label: "المنتجات", icon: Package, exact: false },
  { href: "/admin/categories", label: "التصنيفات", icon: LayoutList, exact: false },
  { href: "/admin/coupons", label: "أكواد الخصم", icon: Tag, exact: false },
  { href: "/admin/reviews", label: "التقييمات", icon: MessageSquare, exact: false },
  { href: "/admin/safka", label: "ربط صفقة", icon: PlugZap, exact: false },
  { href: "/admin/settings", label: "الإعدادات", icon: Settings, exact: false },
];

export function AdminSidebar({ userEmail }: { userEmail: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const nav = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-line px-5 py-5">
        <Image
          src="/bitora-mark-v2.png"
          alt={SITE.name}
          width={36}
          height={36}
          className="size-9 rounded-md object-contain"
        />
        <div>
          <p className="font-bold leading-5 text-ink">{SITE.name}</p>
          <p className="text-[11px] text-muted">لوحة التحكم</p>
        </div>
      </div>

      {/* Links */}
      <nav
        className="flex-1 space-y-1 overflow-y-auto p-3"
        aria-label="قائمة الإدارة"
      >
        {NAV_ITEMS.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-brand-soft text-brand-ink"
                  : "text-ink/70 hover:bg-surface hover:text-ink"
              )}
              aria-current={active ? "page" : undefined}
            >
              <item.icon className="size-4.5 shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {"badge" in item && item.badge ? <NewOrdersBadge /> : null}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="space-y-1 border-t border-line p-3">
        <Link
          href="/"
          target="_blank"
          className="flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-ink/70 transition-colors hover:bg-surface hover:text-ink"
        >
          <ExternalLink className="size-4.5 shrink-0" aria-hidden />
          عرض المتجر
        </Link>

        <div className="px-3.5 pb-2 pt-1">
          <p className="truncate text-[11px] leading-5 text-muted">
            {userEmail}
          </p>
        </div>

        <form action={adminLogoutAction}>
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium text-danger/90 transition-colors hover:bg-danger/5 hover:text-danger"
          >
            <LogOut className="size-4.5 shrink-0" aria-hidden />
            تسجيل الخروج
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar — white */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-e border-line bg-white lg:block">
        {nav}
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <Image
            src="/bitora-mark-v2.png"
            alt={SITE.name}
            width={32}
            height={32}
            className="size-8 rounded object-contain"
          />
          <span className="text-sm font-bold">لوحة التحكم</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid size-10 cursor-pointer place-items-center rounded-lg text-ink/70 hover:bg-surface hover:text-ink"
          aria-label="فتح القائمة"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </div>

      {/* Mobile drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-ink/30"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <aside className="absolute inset-y-0 end-0 w-72 max-w-[85vw] border-s border-line bg-white shadow-card-hover">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute end-4 top-4 grid size-9 cursor-pointer place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
              aria-label="إغلاق القائمة"
            >
              <X className="size-5" aria-hidden />
            </button>
            {nav}
          </aside>
        </div>
      ) : null}
    </>
  );
}
