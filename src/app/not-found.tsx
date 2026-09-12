import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60dvh] flex-col items-center justify-center py-16 text-center">
      <p className="font-mono text-6xl font-bold text-brand-ink sm:text-7xl">
        404
      </p>
      <h1 className="mt-6 text-2xl font-bold sm:text-3xl">
        الصفحة غير موجودة
      </h1>
      <p className="mt-3 max-w-sm text-sm leading-7 text-muted">
        يبدو أنك وصلت إلى صفحة غير موجودة — لكن تشكيلتنا الطبية في انتظارك.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/products"
          className="inline-flex h-12 items-center justify-center rounded-lg bg-brand px-8 text-base font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          تصفح المنتجات
        </Link>
        <Link
          href="/"
          className="inline-flex h-12 items-center justify-center rounded-lg border border-line bg-white px-8 text-base font-semibold transition-colors hover:border-brand-line hover:text-brand-ink"
        >
          الرئيسية
        </Link>
      </div>
    </div>
  );
}
