"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";

export default function StoreError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[store] render error:", error);
  }, [error]);

  return (
    <div className="container-page py-16">
      <ErrorState
        title="حدث خطأ غير متوقع"
        description="تعذر تحميل هذه الصفحة. يرجى المحاولة مرة أخرى."
        action={
          <Button variant="secondary" onClick={reset}>
            إعادة المحاولة
          </Button>
        }
      />
    </div>
  );
}
