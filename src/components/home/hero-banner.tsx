"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { BannerSlide } from "@/lib/settings-shared";

/**
 * Full-width homepage banner. Admin-managed images slide automatically
 * when there is more than one (pauses on hover, dots to switch).
 */
export function HeroBanner({ slides }: { slides: BannerSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const active = count > 0 ? index % count : 0;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;

  return (
    <div
      dir="ltr"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-2xl border border-line bg-white"
    >
      <div
        className="flex transition-transform duration-700 ease-out"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {slides.map((slide, i) => (
          <div
            key={`${slide.image}-${i}`}
            className="relative aspect-[16/9] w-full shrink-0 sm:aspect-[5/2] lg:aspect-[3/1]"
          >
            {slide.link ? (
              <Link
                href={slide.link}
                className="absolute inset-0 block"
                aria-label={`بانر Bitora ${i + 1}`}
              >
                <Image
                  src={slide.image}
                  alt={`بانر Bitora ${i + 1}`}
                  fill
                  priority={i === 0}
                  sizes="(max-width: 1280px) 100vw, 1216px"
                  className="object-cover"
                />
              </Link>
            ) : (
              <Image
                src={slide.image}
                alt={`بانر Bitora ${i + 1}`}
                fill
                priority={i === 0}
                sizes="(max-width: 1280px) 100vw, 1216px"
                className="object-cover"
              />
            )}
          </div>
        ))}
      </div>

      {count > 1 ? (
        <>
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/35 to-transparent"
            aria-hidden
          />
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`عرض صورة البانر ${i + 1}`}
                aria-current={i === active}
                className={cn(
                  "h-2 cursor-pointer rounded-full transition-all",
                  i === active
                    ? "w-6 bg-brand"
                    : "w-2 bg-white/70 hover:bg-white"
                )}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
