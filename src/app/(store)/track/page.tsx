import type { Metadata } from "next";
import { TrackOrderForm } from "@/components/orders/track-order-form";

export const metadata: Metadata = {
  title: "تتبع طلبك",
  description: "تابع حالة طلبك برقم الطلب ورقم الموبايل.",
  robots: { index: false },
};

type PageProps = {
  searchParams: Promise<{ order?: string }>;
};

export default async function TrackOrderPage({ searchParams }: PageProps) {
  const { order } = await searchParams;
  // Prefill from /track?order=BS-XXXXXX (e.g. the order-success page).
  const initialOrderNumber = (order ?? "").trim().toUpperCase().slice(0, 20);

  return (
    <div className="container-page py-10 sm:py-12">
      <header className="mx-auto max-w-xl text-center">
        <p className="section-kicker">خدمة العملاء</p>
        <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">تتبع طلبك</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          اكتب رقم الطلب ورقم الموبايل المستخدم في الطلب لتعرف حالته الحالية
          وخطوات التوصيل.
        </p>
      </header>

      <div className="mx-auto mt-8 max-w-xl">
        <TrackOrderForm initialOrderNumber={initialOrderNumber} />
      </div>
    </div>
  );
}
