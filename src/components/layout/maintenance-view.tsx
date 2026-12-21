import Image from "next/image";
import { Phone, Mail, MessageCircle, Wrench } from "lucide-react";
import type { StoreSettings } from "@/lib/db/settings";
import { SITE } from "@/lib/constants";

/**
 * Shown to visitors when maintenance mode is enabled.
 * Clean, on-brand (white + green) and reassuring.
 */
export function MaintenanceView({ settings }: { settings: StoreSettings }) {
  const hasContact =
    settings.storePhone || settings.storeEmail || settings.whatsapp;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-4 py-16 text-center">
      <Image
        src="/bitora-mark-v2.png"
        alt={`شعار ${SITE.name}`}
        width={96}
        height={96}
        className="size-20 rounded-xl object-contain"
        priority
      />

      <div className="mt-8 grid size-16 place-items-center rounded-full border border-brand-line bg-brand-soft">
        <Wrench className="size-7 text-brand-ink" aria-hidden />
      </div>

      <h1 className="mt-6 text-2xl font-bold sm:text-3xl">
        الموقع تحت الصيانة
      </h1>
      <p className="mt-4 max-w-md text-sm leading-8 text-muted sm:text-base">
        {settings.maintenanceMessage}
      </p>

      {hasContact ? (
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {settings.storePhone ? (
            <a
              href={`tel:${settings.storePhone}`}
              dir="ltr"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              <Phone className="size-4" aria-hidden />
              {settings.storePhone}
            </a>
          ) : null}

          {settings.whatsapp ? (
            <a
              href={`https://wa.me/${settings.whatsapp.replace(/[^\d]/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              <MessageCircle className="size-4" aria-hidden />
              واتساب
            </a>
          ) : null}

          {settings.storeEmail ? (
            <a
              href={`mailto:${settings.storeEmail}`}
              dir="ltr"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              <Mail className="size-4" aria-hidden />
              {settings.storeEmail}
            </a>
          ) : null}
        </div>
      ) : null}

      <p className="mt-10 text-xs text-muted">
        {SITE.name} — {SITE.nameLatin}
      </p>
    </div>
  );
}
