import { ReviewForm } from "@/components/products/review-form";
import { Stars } from "@/components/products/stars";
import type { ReviewInfo, ReviewSummary } from "@/lib/db/reviews";

export function ProductReviews({
  productId,
  productSlug,
  reviews,
  summary,
}: {
  productId: string;
  productSlug: string;
  reviews: ReviewInfo[];
  summary: ReviewSummary;
}) {
  return (
    <section className="mt-9 border-t border-line pt-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-sm font-bold text-ink">مراجعات العملاء</h2>
        {summary.count > 0 ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <Stars rating={Math.round(summary.average)} />
            <span className="font-semibold text-ink">
              {summary.average} من 5
            </span>
            <span>({summary.count} مراجعة)</span>
          </p>
        ) : null}
      </div>

      {reviews.length > 0 ? (
        <ul className="mb-8 space-y-4">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="rounded-xl border border-line bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-ink">{review.name}</p>
                <Stars rating={review.rating} />
              </div>
              <p className="mt-2 text-sm leading-7 text-muted">
                {review.comment}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-8 rounded-lg border border-dashed border-line bg-surface/50 px-4 py-6 text-center text-sm text-muted">
          لا توجد مراجعات معتمدة بعد — كن أول من يشارك رأيه!
        </p>
      )}

      <div className="rounded-xl border border-line bg-surface/40 p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-bold text-ink">اكتب مراجعتك</h3>
        <ReviewForm productSlug={productSlug} />
      </div>
      {/* productId reserved for future "helpful" votes */}
      <span className="hidden">{productId}</span>
    </section>
  );
}
