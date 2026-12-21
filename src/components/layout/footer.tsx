import Image from "next/image";
import Link from "next/link";
import { Banknote, Instagram, Facebook, MessageCircle, RotateCcw, Truck } from "lucide-react";
import { SITE } from "@/lib/constants";
import type { StoreSettings } from "@/lib/db/settings";

const QUICK_LINKS = [
  { href: "/", label: "الرئيسية" },
  { href: "/products", label: "المنتجات" },
  { href: "/products?discount=1", label: "العروض" },
  { href: "/track", label: "تتبع طلبك" },
];

export function Footer({ settings }: { settings: StoreSettings }) {
  const email = settings.storeEmail ?? SITE.contactEmail;

  return (
    <footer id="contact" className="border-t border-line bg-surface">
      <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        {/* Brand */}
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <Image
              src="/bitora-mark-v2.png"
              alt={`شعار ${SITE.name}`}
              width={52}
              height={52}
              className="size-13 rounded-xl object-contain"
            />
            <span className="text-2xl font-extrabold tracking-tight text-ink">
              {SITE.name}
            </span>
          </div>
          <p className="max-w-xs text-sm leading-7 text-muted">
            {SITE.nameLatin} — منتجات مختارة بعناية من الإلكترونيات والمنزل
            والموضة والجمال وأكثر، بأسعار مناسبة وتوصيل لكل محافظات مصر.
          </p>
          {(settings.facebookUrl || settings.instagramUrl) && (
            <div className="flex items-center gap-2">
              {settings.facebookUrl ? (
                <a
                  href={settings.facebookUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="صفحة فيسبوك"
                  className="grid size-9 place-items-center rounded-lg border border-line bg-white text-muted transition-colors hover:border-brand-line hover:text-brand-ink"
                >
                  <Facebook className="size-4" aria-hidden />
                </a>
              ) : null}
              {settings.instagramUrl ? (
                <a
                  href={settings.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="صفحة إنستجرام"
                  className="grid size-9 place-items-center rounded-lg border border-line bg-white text-muted transition-colors hover:border-brand-line hover:text-brand-ink"
                >
                  <Instagram className="size-4" aria-hidden />
                </a>
              ) : null}
            </div>
          )}
        </div>

        {/* Quick links */}
        <nav aria-label="روابط سريعة">
          <h3 className="mb-4 text-sm font-bold text-ink">روابط سريعة</h3>
          <ul className="space-y-2.5">
            {QUICK_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="text-sm text-muted transition-colors hover:text-brand-ink"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Shopping info */}
        <div>
          <h3 className="mb-4 text-sm font-bold text-ink">معلومات الشراء</h3>
          <ul className="space-y-3">
            <li className="flex items-center gap-2.5 text-sm text-muted">
              <Banknote className="size-4 shrink-0 text-brand-ink" aria-hidden />
              الدفع عند الاستلام
            </li>
            <li className="flex items-start gap-2.5 text-sm text-muted">
              <Truck className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden />
              {settings.shippingNote}
            </li>
            <li className="flex items-center gap-2.5 text-sm text-muted">
              <RotateCcw className="size-4 shrink-0 text-brand-ink" aria-hidden />
              استبدال أو استرجاع خلال 14 يومًا
            </li>
          </ul>
        </div>

        {/* Contact */}
        <div>
          <h3 className="mb-4 text-sm font-bold text-ink">تواصل معنا</h3>
          <ul className="space-y-3 text-sm text-muted">
            <li>
              <a
                href={`mailto:${email}`}
                className="transition-colors hover:text-brand-ink"
                dir="ltr"
              >
                {email}
              </a>
            </li>
            {settings.storePhone ? (
              <li>
                <a
                  href={`tel:${settings.storePhone}`}
                  dir="ltr"
                  className="transition-colors hover:text-brand-ink"
                >
                  {settings.storePhone}
                </a>
              </li>
            ) : null}
            {settings.whatsapp ? (
              <li>
                <a
                  href={`https://wa.me/${settings.whatsapp.replace(/[^\d]/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-brand-ink"
                >
                  <MessageCircle className="size-4" aria-hidden />
                  واتساب
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="container-page flex flex-col items-center justify-between gap-2 py-5 text-xs text-muted sm:flex-row">
          <p>
            © {new Date().getFullYear()} {SITE.name} — {SITE.nameLatin}. جميع
            الحقوق محفوظة
          </p>
          <p>الدفع عند الاستلام · شحن لكل مصر</p>
        </div>
      </div>
    </footer>
  );
}
