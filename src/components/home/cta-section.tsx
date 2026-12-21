import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { loadCatalog } from "@/components/home/loaders";
import { cn } from "@/lib/utils";

const CTA_POINTS = [
  "دفع عند الاستلام",
  "شحن سريع لكل مصر",
  "استرجاع خلال 14 يوم",
];

export function CtaSectionView({
  images,
  offersEnabled,
}: {
  images: string[];
  offersEnabled: boolean;
}) {
  const cards = images.slice(0, 3);

  return (
    <section>
      <div className="container-page pt-4 pb-14 sm:pt-6 sm:pb-16">
        <div className="relative overflow-hidden rounded-2xl bg-ink px-6 py-10 text-white sm:px-10 sm:py-14 lg:px-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-28 -end-20 size-72 rounded-full bg-brand/20 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-32 -start-16 size-72 rounded-full bg-brand/10 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:22px_22px]"
          />

          <div className="relative grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <p className="text-sm font-bold text-brand">جاهز تبدأ؟</p>
              <h2 className="mt-2 text-2xl font-bold leading-snug sm:text-3xl lg:text-4xl">
                جاهز تسوّق منتجاتك المفضلة؟
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-8 text-white/70 sm:text-base">
                اطلب دلوقتي واستلم وادفع عند باب بيتك — شحن لكل محافظات مصر.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/products"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-7 text-sm font-bold text-ink transition-colors hover:bg-brand-strong sm:text-base"
                >
                  تسوق الآن
                  <ArrowLeft className="size-4.5" aria-hidden />
                </Link>
                <Link
                  href={offersEnabled ? "/products?discount=1" : "/track"}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/5 px-7 text-sm font-bold text-white transition-colors hover:bg-white/10 sm:text-base"
                >
                  {offersEnabled ? "اكتشف العروض" : "تتبع طلبك"}
                </Link>
              </div>

              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/65 sm:text-[13px]">
                {CTA_POINTS.map((point) => (
                  <li key={point} className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-brand" aria-hidden />
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative mx-auto hidden h-60 w-full max-w-md sm:block lg:h-64">
              {cards.length > 0 ? (
                <div className="flex h-full items-center justify-center gap-3">
                  {cards.map((src, index) => (
                    <div
                      key={`${src}-${index}`}
                      className={cn(
                        "w-32 shrink-0 rounded-xl border border-white/15 bg-white p-2 shadow-card-hover lg:w-36",
                        index === 0 && "translate-y-4 -rotate-6",
                        index === 1 && "z-10 -translate-y-3 scale-105",
                        index === 2 && "translate-y-4 rotate-6"
                      )}
                    >
                      <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-surface">
                        <Image
                          src={src}
                          alt=""
                          fill
                          sizes="144px"
                          className="object-contain"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid h-full place-items-center">
                  <div className="grid size-40 place-items-center rounded-2xl border border-white/10 bg-white/5">
                    <Image
                      src="/bitora-mark-v2.png"
                      alt=""
                      width={96}
                      height={96}
                      className="size-20 object-contain"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export async function CtaSection({
  offersEnabled,
}: {
  offersEnabled: boolean;
}) {
  const catalog = await loadCatalog();
  const images = catalog
    .map((product) => product.imageUrl)
    .filter((url): url is string => Boolean(url))
    .slice(0, 3);

  return <CtaSectionView images={images} offersEnabled={offersEnabled} />;
}
