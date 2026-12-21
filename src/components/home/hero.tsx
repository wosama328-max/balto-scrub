import { HeroBanner } from "@/components/home/hero-banner";
import type { BannerSlide } from "@/lib/settings-shared";

/**
 * Homepage hero: the admin-managed banner carousel only. It sits on white,
 * and the next homepage section follows right below it on the surface tone.
 */
export function Hero({ slides }: { slides: BannerSlide[] }) {
  if (slides.length === 0) return null;

  return (
    <section className="bg-white pt-4 pb-4 sm:pt-6 sm:pb-5">
      <div className="container-page">
        <HeroBanner slides={slides} />
      </div>
    </section>
  );
}
