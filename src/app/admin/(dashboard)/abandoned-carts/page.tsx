import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  Phone,
  Search,
  ShoppingCart,
  StickyNote,
  User,
} from "lucide-react";
import { getCheckoutDrafts } from "@/lib/db/checkout-drafts";
import { DeleteCheckoutDraftButton } from "@/components/admin/delete-checkout-draft-button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    page?: string;
  }>;
};

function pageHref(q: string, page: number): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query
    ? `/admin/abandoned-carts?${query}`
    : "/admin/abandoned-carts";
}

export default async function AdminAbandonedCartsPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const { drafts, total, pageCount } = await getCheckoutDrafts({ q, page });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">السلات المتروكة</h1>
          <p className="mt-1 text-sm text-muted">
            {formatNumber(total)} سلة غير مكتملة — بيانات العملاء ومحتويات
            السلة تُحفظ تلقائيًا أثناء كتابة نموذج إتمام الطلب.
          </p>
        </div>
      </header>

      <form
        action="/admin/abandoned-carts"
        method="get"
        className="card-surface flex flex-wrap items-end gap-3 p-4"
      >
        <div className="min-w-56 flex-1">
          <label
            htmlFor="drafts-search"
            className="mb-1.5 block text-xs font-semibold text-muted"
          >
            بحث بالاسم أو رقم الهاتف أو العنوان
          </label>
          <input
            id="drafts-search"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="مثال: أحمد أو 01012345678"
            className="input-base h-11 w-full"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          <Search className="size-4" aria-hidden />
          بحث
        </button>
        {q ? (
          <Link
            href="/admin/abandoned-carts"
            className="inline-flex h-11 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-muted transition-colors hover:text-ink"
          >
            مسح البحث
          </Link>
        ) : null}
      </form>

      {drafts.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={q ? "لا توجد نتائج" : "لا توجد سلات متروكة حاليًا"}
          description={
            q
              ? "لم نعثر على سلة بهذا الاسم أو رقم الهاتف أو العنوان — جرّب بحثًا آخر."
              : "أول ما يبدأ عميل في كتابة بياناته بصفحة إتمام الطلب وما يكملش الطلب، هتظهر بياناته وسلته هنا تلقائيًا."
          }
        />
      ) : (
        <>
          <ul className="space-y-4">
            {drafts.map((draft) => {
              const place = [draft.governorate, draft.city]
                .filter(Boolean)
                .join(" — ");
              const itemCount = draft.items.reduce(
                (sum, item) => sum + item.quantity,
                0
              );

              return (
                <li key={draft.id} className="card-surface p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-ink">
                          {draft.fullName || "بدون اسم"}
                        </h2>
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-ink">
                          {formatNumber(itemCount)} قطعة
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden />
                          آخر تحديث: {formatDateTime(draft.updatedAt)}
                        </span>
                        <span>
                          أول حفظ: {formatDateTime(draft.createdAt)}
                        </span>
                      </p>
                    </div>
                    <DeleteCheckoutDraftButton draftId={draft.id} />
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-2 text-sm">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                        <User className="size-3.5" aria-hidden />
                        بيانات التواصل
                      </p>
                      {draft.phone ? (
                        <a
                          href={`tel:${draft.phone}`}
                          className="flex items-center gap-1.5 font-semibold text-brand-ink hover:underline"
                          dir="ltr"
                        >
                          <Phone className="size-3.5" aria-hidden />
                          {draft.phone}
                        </a>
                      ) : (
                        <p className="text-xs text-muted">رقم الهاتف غير مكتوب</p>
                      )}
                      {draft.alternatePhone ? (
                        <p
                          className="flex items-center gap-1.5 text-xs text-muted"
                          dir="ltr"
                        >
                          <Phone className="size-3" aria-hidden />
                          بديل: {draft.alternatePhone}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-2 text-sm">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                        <MapPin className="size-3.5" aria-hidden />
                        العنوان
                      </p>
                      <p className="text-xs font-medium text-ink">
                        {place || "لم يتم اختيار المحافظة/المدينة"}
                      </p>
                      <p className="text-xs leading-5 text-muted">
                        {draft.address || "لم يتم كتابة العنوان بالتفصيل"}
                      </p>
                    </div>

                    <div className="space-y-2 text-sm">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                        <StickyNote className="size-3.5" aria-hidden />
                        ملاحظات
                      </p>
                      <p className="whitespace-pre-line text-xs leading-5 text-muted">
                        {draft.notes || "لا توجد ملاحظات"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 rounded-lg border border-line bg-surface/50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-muted">
                        محتويات السلة ({formatNumber(draft.items.length)}{" "}
                        منتج)
                      </p>
                      {draft.subtotal > 0 ? (
                        <p className="text-sm font-bold text-brand-ink">
                          {formatPrice(draft.subtotal)}
                        </p>
                      ) : null}
                    </div>
                    {draft.items.length === 0 ? (
                      <p className="mt-2 text-xs text-muted">
                        لا توجد منتجات محفوظة في هذه السلة.
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-line/70">
                        {draft.items.map((item, index) => (
                          <li
                            key={`${draft.id}-${item.productId}-${item.size}-${item.color ?? ""}-${index}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-ink">
                                {item.name || "منتج"}
                              </p>
                              <p className="mt-0.5 text-muted">
                                {item.size ? `مقاس ${item.size}` : ""}
                                {item.size && item.color ? " — " : ""}
                                {item.color || ""}
                                {" — "}الكمية: {formatNumber(item.quantity)}
                              </p>
                            </div>
                            {item.price > 0 ? (
                              <span className="font-semibold tabular-nums text-ink">
                                {formatPrice(item.price * item.quantity)}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {pageCount > 1 ? (
            <nav
              className="flex items-center justify-between gap-3"
              aria-label="صفحات السلات المتروكة"
            >
              {page > 1 ? (
                <Link
                  href={pageHref(q, page - 1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-line"
                >
                  <ArrowRight className="size-4" aria-hidden />
                  السابق
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted">
                صفحة {formatNumber(page)} من {formatNumber(pageCount)}
              </span>
              {page < pageCount ? (
                <Link
                  href={pageHref(q, page + 1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-line"
                >
                  التالي
                  <ArrowLeft className="size-4" aria-hidden />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
