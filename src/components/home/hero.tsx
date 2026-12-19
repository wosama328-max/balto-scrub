import { HeroBanner } from "@/components/home/hero-banner";
import type { BannerSlide } from "@/lib/settings-shared";

/**
 * Homepage hero: the admin-managed banner carousel only. The next
 * homepage section follows directly below it.
 */
export function Hero({ slides }: { slides: BannerSlide[] }) {
  if (slides.length === 0) return null;

  return (
    <section className="pt-4 pb-8 sm:pt-6 sm:pb-10">
      <div className="container-page">
        <HeroBanner slides={slides} />
      </div>
    </section>
  );
}
