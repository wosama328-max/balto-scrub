"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { ORDER_STATUSES, ORDER_STATUS_LABELS } from "@/lib/constants";

export function OrdersFilters({
  initialQuery,
  initialStatus,
  initialDate,
}: {
  initialQuery: string;
  initialStatus: string;
  initialDate: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  const hasFilters = initialQuery || initialStatus || initialDate;

  function apply(next: { status?: string; date?: string }) {
    const search = new URLSearchParams();
    const q = (query ?? initialQuery).trim();
    if (q) search.set("q", q);
    const status = next.status !== undefined ? next.status : initialStatus;
    if (status) search.set("status", status);
    const date = next.date !== undefined ? next.date : initialDate;
    if (date) search.set("date", date);
    router.push(`/admin/orders${search.toString() ? `?${search}` : ""}`);
  }

  function clearAll() {
    setQuery("");
    router.push("/admin/orders");
  }

  return (
    <form
      className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        apply({});
      }}
    >
      {/* Search */}
      <div className="relative flex-1">
        <Search
          className="absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث برقم الطلب أو اسم العميل أو الهاتف..."
          className="input-base pe-10"
          aria-label="بحث في الطلبات"
        />
      </div>

      {/* Status */}
      <select
        value={initialStatus}
        onChange={(e) => apply({ status: e.target.value })}
        className="input-base sm:w-44"
        aria-label="تصفية بالحالة"
      >
        <option value="">كل الحالات</option>
        {ORDER_STATUSES.map((s) => (
          <option key={s} value={s}>
            {ORDER_STATUS_LABELS[s]}
          </option>
        ))}
      </select>

      {/* Date */}
      <input
        type="date"
        value={initialDate}
        onChange={(e) => apply({ date: e.target.value })}
        className="input-base sm:w-44"
        aria-label="تصفية بالتاريخ"
      />

      <button
        type="submit"
        className="h-11 cursor-pointer rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
      >
        بحث
      </button>

      {hasFilters ? (
        <button
          type="button"
          onClick={clearAll}
          className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-medium text-muted transition-colors hover:text-ink"
        >
          <X className="size-4" aria-hidden />
          مسح
        </button>
      ) : null}
    </form>
  );
}
