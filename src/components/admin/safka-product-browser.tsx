"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  PackageSearch,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  importSafkaProductAction,
  listSafkaProductsAction,
} from "@/actions/admin/safka";
import type {
  SafkaProductListItem,
  SafkaProductListResult,
} from "@/lib/safka/admin-types";
import { formatNumber, formatPrice } from "@/lib/format";

type ImportedLink = { productId: string; slug: string };

type InitialResult = {
  items: SafkaProductListItem[];
  totalItems: number;
  pages: number;
  currentPage: number;
};

const PRICING_OPTIONS = [
  { value: "suggested", label: "سعر البيع المقترح من صفقة" },
  { value: "margin", label: "سعر التكلفة + نسبة ربح %" },
];

export function SafkaProductBrowser({
  categories,
  initial,
  initialError,
  importedBySafkaId,
}: {
  categories: { id: string; name: string }[];
  initial: InitialResult | null;
  initialError: string | null;
  importedBySafkaId: Record<string, ImportedLink>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [result, setResult] = useState<InitialResult | null>(initial);
  const [loadError, setLoadError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState("");
  const [pricingMode, setPricingMode] = useState<"suggested" | "margin">(
    "suggested"
  );
  const [marginPercent, setMarginPercent] = useState("30");
  const [imported, setImported] = useState<Record<string, ImportedLink>>(
    importedBySafkaId
  );

  async function load(page: number, search: string) {
    setLoading(true);
    setLoadError(null);
    const res: SafkaProductListResult = await listSafkaProductsAction({
      query: search,
      page,
    });
    setLoading(false);
    if (!res.ok) {
      setLoadError(res.error);
      return;
    }
    setResult({
      items: res.items,
      totalItems: res.totalItems,
      pages: res.pages,
      currentPage: res.currentPage,
    });
  }

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    setActiveQuery(query);
    void load(1, query);
  }

  async function handleImport(item: SafkaProductListItem) {
    setBusyId(item.id);
    const margin = Number(marginPercent);
    const res = await importSafkaProductAction(item.id, {
      categoryId: categoryId || null,
      pricingMode,
      marginPercent: Number.isFinite(margin) ? margin : 30,
    });
    setBusyId(null);
    if (!res.ok) {
      toast({ variant: "error", title: res.error });
      return;
    }
    toast({ variant: "success", title: res.message });
    setImported((prev) => ({
      ...prev,
      [item.id]: { productId: res.productId, slug: res.slug },
    }));
    startTransition(() => router.refresh());
  }

  const categoryOptions = [
    { value: "", label: "بدون تصنيف (أو الاحتفاظ بالحالي)" },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const marginNum = Number(marginPercent);
  const effectiveMargin =
    Number.isFinite(marginNum) && marginNum >= 0 ? marginNum : 0;

  return (
    <section className="card-surface overflow-hidden">
      <div className="border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
            <PackageSearch className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-bold">منتجات صفقة — استيراد وتحديث</h2>
            <p className="mt-1 text-xs leading-6 text-muted">
              ابحث في منتجات حسابك على صفقة واستوردها للمتجر. المنتجات
              المستوردة بتربط تلقائيًا وتتحدث كمان لما تضيفها من لوحة صفقة
              (productHook).
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {/* Options */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="التصنيف للمنتجات الجديدة"
            name="safkaImportCategory"
            options={categoryOptions}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          />
          <Select
            label="طريقة تحديد السعر"
            name="safkaPricingMode"
            options={PRICING_OPTIONS}
            value={pricingMode}
            onChange={(e) =>
              setPricingMode(e.target.value === "margin" ? "margin" : "suggested")
            }
          />
          {pricingMode === "margin" ? (
            <Input
              label="نسبة الربح %"
              name="safkaMarginPercent"
              type="number"
              inputMode="decimal"
              min={0}
              max={1000}
              step={1}
              value={marginPercent}
              onChange={(e) => setMarginPercent(e.target.value)}
              hint="السعر = تكلفة صفقة × (1 + النسبة)"
            />
          ) : (
            <div className="flex items-end pb-1">
              <p className="text-xs leading-6 text-muted">
                بيفضّل «سعر البيع المقترح» المكتوب في ملاحظة المنتج على صفقة،
                وإلا سعر الخيارات/العمولة.
              </p>
            </div>
          )}
        </div>

        {/* Search */}
        <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <Input
              label="بحث في منتجات صفقة"
              name="safkaQuery"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="اسم المنتج أو الباركود..."
              hint="اتركه فارغًا لعرض كل المنتجات"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            className="h-11"
            loading={loading}
          >
            <Search className="size-4" aria-hidden />
            بحث
          </Button>
        </form>

        {loadError ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
          >
            {loadError}
          </div>
        ) : null}

        {loading && !result ? (
          <p className="py-8 text-center text-sm text-muted">
            جارٍ تحميل منتجات صفقة...
          </p>
        ) : null}

        {result ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                {formatNumber(result.totalItems)} منتج · صفحة{" "}
                {formatNumber(result.currentPage)} من {formatNumber(result.pages)}
              </span>
              {result.pages > 1 ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loading || result.currentPage <= 1}
                    onClick={() =>
                      void load(result.currentPage - 1, activeQuery)
                    }
                  >
                    <ArrowRight className="size-4" aria-hidden />
                    السابق
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loading || result.currentPage >= result.pages}
                    onClick={() =>
                      void load(result.currentPage + 1, activeQuery)
                    }
                  >
                    التالي
                    <ArrowLeft className="size-4" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </div>

            {result.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
                لا توجد منتجات مطابقة في حساب صفقة.
              </p>
            ) : (
              <ul className="grid gap-3">
                {result.items.map((item) => {
                  const linked = imported[item.id];
                  const busy = busyId === item.id;
                  const cost = item.salePrice ?? 0;
                  const marginPrice =
                    Math.round(cost * (1 + effectiveMargin / 100) * 100) / 100;
                  const displayPrice =
                    pricingMode === "margin"
                      ? marginPrice
                      : item.suggestedPrice ??
                        (cost > 0 ? cost + (item.commission ?? 0) : 0);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-white p-3 sm:p-4"
                    >
                      <div className="relative size-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                        {item.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.image}
                            alt={item.name}
                            className="size-full object-contain"
                            loading="lazy"
                          />
                        ) : (
                          <span className="grid size-full place-items-center text-[10px] text-muted">
                            بدون صورة
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="line-clamp-1 text-sm font-bold text-ink">
                            {item.name}
                          </p>
                          {linked ? (
                            <Badge variant="success">مستورد</Badge>
                          ) : null}
                          {!item.isActive ? (
                            <Badge variant="neutral">غير نشط</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                          <span>
                            كود صفقة:{" "}
                            <span className="font-mono" dir="ltr">
                              {item.id}
                            </span>
                          </span>
                          {item.barcode ? (
                            <span>باركود: {item.barcode}</span>
                          ) : null}
                          <span>{formatNumber(item.propertyCount)} خيار</span>
                        </p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {item.salePrice !== null ? (
                            <span className="text-muted">
                              تكلفة صفقة:{" "}
                              <span className="font-semibold text-ink">
                                {formatPrice(item.salePrice)}
                              </span>
                            </span>
                          ) : null}
                          {item.suggestedPrice !== null ? (
                            <span className="text-muted">
                              مقترح: {formatPrice(item.suggestedPrice)}
                            </span>
                          ) : null}
                          {item.commission !== null ? (
                            <span className="text-muted">
                              عمولة: {formatPrice(item.commission)}
                            </span>
                          ) : null}
                          {displayPrice > 0 ? (
                            <span className="font-bold text-brand-ink">
                              سعر المتجر: {formatPrice(displayPrice)}
                            </span>
                          ) : null}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {linked ? (
                          <Link
                            href={`/admin/products/${linked.productId}/edit`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-brand-ink hover:underline"
                          >
                            <ExternalLink className="size-3.5" aria-hidden />
                            صفحة المنتج
                          </Link>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant={linked ? "secondary" : "primary"}
                          loading={busy}
                          disabled={busyId !== null}
                          onClick={() => void handleImport(item)}
                        >
                          <Download className="size-4" aria-hidden />
                          {linked ? "تحديث من صفقة" : "استيراد للمتجر"}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
