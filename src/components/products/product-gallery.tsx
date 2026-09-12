"use client";

import Image from "next/image";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProductImageInfo } from "@/lib/db/types";

/**
 * Product gallery — RTL-aware arrows: in RTL, "next" points left.
 */
export function ProductGallery({
  images,
  name,
}: {
  images: ProductImageInfo[];
  name: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const count = images.length;
  const hasMultiple = count > 1;

  const goTo = (index: number) => {
    setActiveIndex((index + count) % count);
  };

  const active = count > 0 ? images[Math.min(activeIndex, count - 1)]! : null;

  return (
    <div className="space-y-3">
      {/* Main image */}
      <div className="group relative aspect-[4/5] overflow-hidden rounded-xl border border-line bg-surface">
        {active ? (
          <Image
            key={active.id}
            src={active.url}
            alt={active.alt ?? name}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-surface p-8">
            <Image
              src="/logo-official.jpg"
              alt={name}
              width={160}
              height={116}
              className="w-auto rounded-lg opacity-80"
            />
          </div>
        )}

        {hasMultiple ? (
          <>
            <button
              type="button"
              onClick={() => goTo(activeIndex - 1)}
              className="absolute end-3 top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line bg-white/90 text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
              aria-label="الصورة السابقة"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIndex + 1)}
              className="absolute start-3 top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line bg-white/90 text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
              aria-label="الصورة التالية"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <span className="absolute bottom-3 start-1/2 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-ink">
              {activeIndex + 1} / {count}
            </span>
          </>
        ) : null}
      </div>

      {/* Thumbnails */}
      {hasMultiple ? (
        <div
          className="flex gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label="صور المنتج"
        >
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              aria-label={`صورة ${index + 1}`}
              onClick={() => goTo(index)}
              className={cn(
                "relative aspect-[4/5] w-16 shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all sm:w-20",
                index === activeIndex
                  ? "border-brand-ink ring-1 ring-brand-line"
                  : "border-line opacity-70 hover:opacity-100"
              )}
            >
              <Image
                src={image.url}
                alt={image.alt ?? `${name} — صورة ${index + 1}`}
                fill
                sizes="80px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
