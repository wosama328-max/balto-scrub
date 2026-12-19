import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Banknote,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { SITE } from "@/lib/constants";

const WHY_CARDS = [
  {
    icon: BadgeCheck,
    title: "منتجات مختارة بعناية",
    description: "نختار لك منتجات عملية ومميزة بجودة تستحق سعرها.",
  },
  {
    icon: Banknote,
    title: "ادفع عند الاستلام",
    description: "استلم طلبك أولًا وتأكد منه قبل الدفع نقدًا.",
  },
  {
    icon: Truck,
    title: "شحن لكل مصر",
    description: "توصيل سريع لكل المحافظات خلال 2–5 أيام عمل.",
  },
  {
    icon: ShieldCheck,
    title: "تسوق مطمئن",
    description: "إمكانية الاستبدال أو الاسترجاع خلال 14 يومًا.",
  },
];

export function WhySection() {
  return (
    <section className="border-y border-brand-line/60 bg-brand-soft/40">
      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_1.4fr] lg:items-center">
          <div>
            <p className="section-kicker">وعدنا لك</p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl lg:leading-snug">
              ليه تشتري من {SITE.name}؟
            </h2>
            <p className="mt-4 text-sm leading-8 text-muted sm:text-base">
              بنختار كل منتج بعناية ونوصله لباب بيتك بأسعار مناسبة — من غير
              تعقيد.
            </p>
            <Link
              href="/products"
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              ابدأ التسوق
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {WHY_CARDS.map((card, index) => (
              <div
                key={card.title}
                className="rounded-2xl border border-line bg-white p-6 transition-all duration-300 hover:border-brand-line hover:shadow-card-hover"
              >
                <div className="flex items-start justify-between">
                  <span className="grid size-11 place-items-center rounded-xl border border-brand-line bg-brand-soft text-brand-ink">
                    <card.icon
                      className="size-5"
                      aria-hidden
                      strokeWidth={1.9}
                    />
                  </span>
                  <span
                    aria-hidden
                    className="text-2xl font-extrabold text-brand-line tabular-nums"
                  >
                    0{index + 1}
                  </span>
                </div>
                <h3 className="mt-4 font-bold">{card.title}</h3>
                <p className="mt-2 text-sm leading-7 text-muted">
                  {card.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
