"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { submitReviewAction, type SubmitReviewState } from "@/actions/submit-review";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { cn } from "@/lib/utils";

const INITIAL: SubmitReviewState = { status: "idle" };

export function ReviewForm({ productSlug }: { productSlug: string }) {
  const [state, formAction, isPending] = useActionState(
    submitReviewAction,
    INITIAL
  );
  const fieldErrors = state.fieldErrors ?? {};

  // تقييم مُختار + مُمرَّر عليه بالماوس (hover)
  const [rating, setRating] = useState(0);
  const [hovered, setHovered] = useState(0);
  const trackedSuccessRef = useRef(false);

  // بعد الإرسال الناجح: نسجّل الحدث مرة واحدة ونرجّع النجوم لأولها
  useEffect(() => {
    if (state.status !== "success") {
      trackedSuccessRef.current = false;
      return;
    }
    if (trackedSuccessRef.current) return;
    trackedSuccessRef.current = true;

    trackAnalyticsEvent({
      eventType: "submit_review",
      productSlug,
      path: `/products/${productSlug}`,
      metadata: { rating },
    });
    setRating(0);
  }, [state.status, productSlug, rating]);

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="productSlug" value={productSlug} />

      {state.status === "success" ? (
        <p className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/5 px-4 py-3 text-sm font-medium text-success">
          <CheckCircle2 className="size-4.5 shrink-0" aria-hidden />
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
        >
          <AlertCircle className="size-4.5 shrink-0" aria-hidden />
          {state.message}
        </p>
      ) : null}

      <fieldset
        className="flex items-center gap-1.5"
        onMouseLeave={() => setHovered(0)}
      >
        <legend className="mb-1.5 text-sm font-medium text-ink">تقييمك</legend>
        {[1, 2, 3, 4, 5].map((value) => {
          const active = value <= (hovered || rating);
          return (
            <label
              key={value}
              className="cursor-pointer"
              title={`${value} من 5`}
              onMouseEnter={() => setHovered(value)}
            >
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                onChange={() => setRating(value)}
                required
                className="sr-only"
              />
              <Star
                className={cn(
                  "size-6 transition-colors",
                  active
                    ? "fill-brand text-brand-ink"
                    : cn(
                        "text-muted/50",
                        fieldErrors.rating && "text-danger/40"
                      )
                )}
                aria-hidden
              />
              <span className="sr-only">{value} من 5</span>
            </label>
          );
        })}
      </fieldset>

      <Input
        label="اسمك"
        name="name"
        required
        placeholder="مثال: د. أحمد"
        error={fieldErrors.name}
        maxLength={40}
      />
      <Textarea
        label="رأيك في المنتج"
        name="comment"
        required
        placeholder="جودة الخامة، المقاس، سرعة التوصيل..."
        error={fieldErrors.comment}
        hint="يُنشر بعد مراجعة إدارة المتجر"
        maxLength={500}
      />

      <Button type="submit" loading={isPending}>
        إرسال التقييم
      </Button>
    </form>
  );
}
