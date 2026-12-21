"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { useProductColor } from "@/components/products/product-color-context";
import { imagesForColor } from "@/lib/product-colors";
import { cn } from "@/lib/utils";
import type { ProductImageInfo, ProductVideoInfo } from "@/lib/db/types";

type GalleryMedia =
  | { type: "image"; id: string; url: string; alt: string | null }
  | { type: "video"; id: string; url: string; title: string | null };

/**
 * Product gallery — images + videos, RTL-aware arrows: in RTL,
 * "next" points left.
 */
export function ProductGallery({
  images,
  videos = [],
  name,
}: {
  images: ProductImageInfo[];
  videos?: ProductVideoInfo[];
  name: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const { selectedColor } = useProductColor();
  const visibleImages = imagesForColor(images, selectedColor);

  useEffect(() => {
    setActiveIndex(0);
  }, [selectedColor]);

  const media: GalleryMedia[] = [
    ...visibleImages.map((image) => ({
      type: "image" as const,
      id: image.id,
      url: image.url,
      alt: image.alt,
    })),
    ...videos.map((video) => ({
      type: "video" as const,
      id: video.id,
      url: video.url,
      title: video.title,
    })),
  ];

  const count = media.length;
  const hasMultiple = count > 1;
  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;

  const goTo = (index: number) => {
    setActiveIndex((index + count) % count);
  };

  const active = count > 0 ? media[safeIndex]! : null;

  return (
    <div className="min-w-0 max-w-full space-y-3">
      {/* Main media — card height follows the image so there is no letterboxing */}
      <div className="group relative overflow-hidden rounded-xl border border-line bg-surface">
        {active?.type === "image" ? (
          <Image
            key={active.id}
            src={active.url}
            alt={active.alt ?? name}
            width={1200}
            height={1500}
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="block h-auto w-full object-contain"
          />
        ) : active?.type === "video" ? (
          <div className="relative flex aspect-video items-center justify-center bg-black">
            <video
              key={active.id}
              src={active.url}
              poster={visibleImages[0]?.url}
              controls
              playsInline
              preload="metadata"
              aria-label={active.title ?? name}
              className="size-full object-contain"
            />
          </div>
        ) : (
          <div className="grid aspect-[4/5] place-items-center bg-surface p-8">
            <Image
              src="/bitora-mark-v2.png"
              alt={name}
              width={160}
              height={160}
              className="w-40 rounded-lg object-contain opacity-80"
            />
          </div>
        )}

        {hasMultiple ? (
          <>
            <button
              type="button"
              onClick={() => goTo(safeIndex - 1)}
              className="absolute end-3 top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line bg-white/90 text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
              aria-label="العنصر السابق"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => goTo(safeIndex + 1)}
              className="absolute start-3 top-1/2 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line bg-white/90 text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
              aria-label="العنصر التالي"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <span className="absolute bottom-3 start-1/2 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-ink">
              {safeIndex + 1} / {count}
            </span>
          </>
        ) : active?.type === "video" ? (
          <span className="pointer-events-none absolute start-3 top-3 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-bold text-white">
            <Play className="size-3 fill-current" aria-hidden />
            فيديو
          </span>
        ) : null}
      </div>

      {/* Thumbnails */}
      {hasMultiple ? (
        <div
          className="flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label="صور وفيديوهات المنتج"
        >
          {media.map((item, index) => (
            <button
              key={`${item.type}-${item.id}`}
              type="button"
              role="tab"
              aria-selected={index === safeIndex}
              aria-label={
                item.type === "video"
                  ? `فيديو ${item.title ?? index + 1}`
                  : `صورة ${index + 1}`
              }
              onClick={() => goTo(index)}
              className={cn(
                "relative aspect-[4/5] w-16 shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all sm:w-20",
                index === safeIndex
                  ? "border-brand-ink ring-1 ring-brand-line"
                  : "border-line opacity-70 hover:opacity-100"
              )}
            >
              {item.type === "image" ? (
                <Image
                  src={item.url}
                  alt={item.alt ?? `${name} — صورة ${index + 1}`}
                  fill
                  sizes="80px"
                  className="object-contain"
                />
              ) : (
                <span className="grid size-full place-items-center bg-ink text-white">
                  <Play className="size-5 fill-current" aria-hidden />
                </span>
              )}
              {item.type === "video" ? (
                <span className="absolute bottom-1 end-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  فيديو
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
