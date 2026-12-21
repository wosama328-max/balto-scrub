import Link from "next/link";
import { Plus } from "lucide-react";

const FAQ_ITEMS = [
  {
    question: "إزاي أطلب من Bitora؟",
    answer:
      "اختار المنتج، حدد المقاس أو اللون لو متاحين، أضفه للسلة وكمّل بياناتك في صفحة الطلب — وهنكلمك لتأكيد الطلب قبل الشحن.",
  },
  {
    question: "إيه طرق الدفع المتاحة؟",
    answer:
      "الدفع عند الاستلام نقدًا — تستلم طلبك أولًا وتتأكد منه قبل ما تدفع.",
  },
  {
    question: "الشحن بيوصل في قد إيه؟",
    answer:
      "بنشحن لكل محافظات مصر خلال 2–5 أيام عمل حسب المحافظة، وهنبلغك أول ما طلبك يطلع للشحن.",
  },
  {
    question: "أقدر أستبدل أو أرجّع المنتج؟",
    answer:
      "أيوه، تقدر تطلب استبدال أو استرجاع خلال 14 يوم من استلام الطلب وفقًا لحالة المنتج.",
  },
  {
    question: "أتابع طلبي إزاي؟",
    answer:
      "من صفحة «تتبع طلبك» اكتب رقم الطلب ورقم الموبايل اللي طلبت بيهم، وهتشوف حالة طلبك خطوة بخطوة.",
  },
];

export function FaqSection() {
  return (
    <section>
      <div className="container-page py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_1.4fr] lg:items-start">
          <div>
            <p className="section-kicker">أسئلة شائعة</p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
              عندك سؤال؟ عندنا الإجابة
            </h2>
            <p className="mt-4 text-sm leading-8 text-muted sm:text-base">
              كل اللي محتاج تعرفه عن الطلب والشحن والدفع — ولو عندك سؤال تاني
              كلمنا في أي وقت.
            </p>
            <Link
              href="/track"
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-6 text-sm font-bold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              تتبع طلبك
            </Link>
          </div>

          <div className="space-y-3">
            {FAQ_ITEMS.map((item) => (
              <details
                key={item.question}
                className="group rounded-xl border border-line bg-white transition-colors open:border-brand-line open:shadow-card"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-bold text-ink sm:text-base [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface text-brand-ink transition-transform duration-300 group-open:rotate-45 group-open:border-brand-line group-open:bg-brand-soft">
                    <Plus className="size-4" aria-hidden />
                  </span>
                </summary>
                <p className="px-5 pb-5 text-sm leading-8 text-muted">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
