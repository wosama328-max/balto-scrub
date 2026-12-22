import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ClipboardList, Package, PhoneCall } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { GoogleAdsPurchaseTracker } from "@/components/analytics/google-ads-purchase";
import { GtmPurchaseTracker } from "@/components/analytics/gtm-purchase";
import { formatPrice } from "@/lib/format";
import { ORDER_NUMBER_PATTERN } from "@/lib/constants";

export const metadata: Metadata = {
  title: "تم استلام طلبك",
  robots: { index: false },
};

type PageProps = {
  searchParams: Promise<{ order?: string; total?: string }>;
};

export default async function OrderSuccessPage({ searchParams }: PageProps) {
  const { order, total } = await searchParams;
  const orderNumber = (order ?? "").trim().toUpperCase();
  const isValid = ORDER_NUMBER_PATTERN.test(orderNumber);
  const totalNumber =
    total !== undefined &&
    total.trim() !== "" &&
    Number.isFinite(Number(total)) &&
    Number(total) >= 0
      ? Number(total)
      : null;

  if (!isValid) {
    return (
      <div className="container-page py-16">
        <ErrorState
          title="رقم الطلب غير صحيح"
          description="تعذر التحقق من هذا الطلب. إذا واجهت مشكلة في طلبك، تواصل معنا وسنساعدك فورًا."
          action={
            <Link
              href="/"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-line bg-white px-6 text-sm font-semibold transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              العودة للرئيسية
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container-page flex justify-center py-14 sm:py-20">
      {totalNumber !== null ? (
        <>
          <GoogleAdsPurchaseTracker
            transactionId={orderNumber}
            value={totalNumber}
          />
          <GtmPurchaseTracker
            transactionId={orderNumber}
            value={totalNumber}
          />
        </>
      ) : null}
      <div className="w-full max-w-lg text-center">
        <div className="mx-auto grid size-20 place-items-center rounded-full border border-brand-line bg-brand-soft">
          <CheckCircle2 className="size-10 text-brand-ink" aria-hidden />
        </div>

        <h1 className="mt-7 text-2xl font-bold sm:text-3xl">
          تم استلام طلبك بنجاح
        </h1>
        <p className="mt-4 text-sm leading-8 text-muted sm:text-base">
          شكرًا لثقتك في Bitora — سيتواصل معك فريقنا قريبًا لتأكيد
          الطلب وتحديد تفاصيل التوصيل.
        </p>

        {/* Order number */}
        <div className="card-surface mt-8 p-6">
          <p className="text-xs font-semibold text-muted">رقم الطلب</p>
          <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-brand-ink sm:text-3xl">
            {orderNumber}
          </p>
          <p className="mt-3 text-xs leading-6 text-muted">
            احتفظ برقم الطلب للمتابعة والاستفسار عن حالته
          </p>
          {totalNumber !== null ? (
            <p className="mt-4 border-t border-line pt-4 text-sm">
              إجمالي الطلب:{" "}
              <span className="font-bold text-brand-ink">
                {formatPrice(totalNumber)}
              </span>{" "}
              — الدفع عند الاستلام
            </p>
          ) : null}
        </div>

        {/* What happens next */}
        <ol className="mt-8 space-y-3 text-start">
          {[
            {
              icon: PhoneCall,
              title: "نتواصل معك",
              description: "سيتصل بك فريقنا على رقم هاتفك لتأكيد الطلب.",
            },
            {
              icon: Package,
              title: "نجهز طلبك",
              description: "نجهز قطعك بعناية ونغلفها جيدًا للشحن.",
            },
            {
              icon: ClipboardList,
              title: "استلم وادفع",
              description: "استلم طلبك وادفع عند الباب — بكل أريحية.",
            },
          ].map((step, index) => (
            <li key={step.title} className="card-surface flex items-start gap-4 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-brand-line bg-brand-soft text-sm font-bold text-brand-ink">
                {index + 1}
              </span>
              <div>
                <p className="flex items-center gap-2 text-sm font-bold">
                  <step.icon className="size-4 text-brand-ink" aria-hidden />
                  {step.title}
                </p>
                <p className="mt-1 text-xs leading-6 text-muted">
                  {step.description}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link
            href={`/track?order=${orderNumber}`}
            className="inline-flex h-12 items-center justify-center rounded-lg bg-brand px-8 text-base font-bold text-ink transition-colors hover:bg-brand-strong"
          >
            تتبع طلبك
          </Link>
          <Link
            href="/products"
            className="inline-flex h-12 items-center justify-center rounded-lg border border-line bg-white px-8 text-base font-semibold transition-colors hover:border-brand-line hover:text-brand-ink"
          >
            متابعة التسوق
          </Link>
        </div>
      </div>
    </div>
  );
}
