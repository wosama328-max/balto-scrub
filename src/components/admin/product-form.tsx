"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ImageManager } from "@/components/admin/image-manager";
import { VideoManager } from "@/components/admin/video-manager";
import { saveProductAction } from "@/actions/admin/products";
import { slugify } from "@/lib/slugify";
import { formatPrice } from "@/lib/format";
import {
  MAX_QUANTITY_TIERS,
  MAX_TIER_QUANTITY,
  MIN_TIER_QUANTITY,
} from "@/lib/offers";
import { cn } from "@/lib/utils";
import {
  COLOR_PRESETS,
  FIT_PRESETS,
  GENDER_PRESETS,
  MATERIAL_PRESETS,
  STANDARD_SIZES,
  USAGE_PRESETS,
} from "@/lib/constants";
import type { SupplierPlatform } from "@/lib/platforms";
import { calcProfit } from "@/lib/profit";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_PRODUCT_IMAGES,
} from "@/lib/validation/product";
import { compressImageFile } from "@/lib/image-resize";
import type { ProductFormState } from "@/lib/checkout-types";
import type { CategoryInfo, ProductDetails } from "@/lib/db/types";

const INITIAL_STATE: ProductFormState = { status: "idle" };

type SizeRow = { size: string; stock: number };
type ColorRow = { name: string; hex: string };
type TierRow = { quantity: string; totalPrice: string };
type BundleProductOption = { id: string; name: string; slug: string; price: number };

function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-0.5 text-xs text-muted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6.5 w-11 shrink-0 cursor-pointer rounded-full border transition-colors",
          checked ? "border-brand-ink bg-brand" : "border-line bg-surface"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full transition-all",
            checked
              ? "start-[calc(100%-1.375rem)] bg-white shadow-sm"
              : "start-0.5 bg-white border border-line"
          )}
          aria-hidden
        />
      </button>
    </div>
  );
}

export function ProductForm({
  mode,
  product,
  categories,
  platforms,
  bundleProductOptions,
  saved,
  warning,
}: {
  mode: "create" | "edit";
  product?: ProductDetails;
  categories: CategoryInfo[];
  platforms: SupplierPlatform[];
  bundleProductOptions: BundleProductOption[];
  saved?: boolean;
  warning?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(
    saveProductAction,
    INITIAL_STATE
  );

  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [description, setDescription] = useState(product?.description ?? "");
  const [categoryId, setCategoryId] = useState(product?.category?.id ?? "");
  const [material, setMaterial] = useState(product?.material ?? "");
  const [gender, setGender] = useState(product?.gender ?? "");
  const [fit, setFit] = useState(product?.fit ?? "");
  const [usageNote, setUsageNote] = useState(product?.usageNote ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [oldPrice, setOldPrice] = useState(
    product?.oldPrice ? String(product.oldPrice) : ""
  );
  const [platform, setPlatform] = useState<string>(
    product?.sourcing?.platform ?? ""
  );
  const [costPrice, setCostPrice] = useState(
    product?.sourcing ? String(product.sourcing.costPrice) : ""
  );
  const [supplierUrl, setSupplierUrl] = useState(
    product?.sourcing?.supplierUrl ?? ""
  );
  const [supplierNote, setSupplierNote] = useState(
    product?.sourcing?.supplierNote ?? ""
  );
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [featured, setFeatured] = useState(product?.featured ?? false);
  const [freeShipping, setFreeShipping] = useState(
    product?.freeShipping ?? false
  );

  const [sizes, setSizes] = useState<SizeRow[]>(
    product?.sizes.map((s) => ({ size: s.size, stock: s.stock })) ?? [
      { size: "قياسي", stock: 100 },
    ]
  );
  const [colors, setColors] = useState<ColorRow[]>(
    product?.colors.map((c) => ({ name: c.name, hex: c.hex })) ?? []
  );
  const [tierRows, setTierRows] = useState<TierRow[]>(
    (product?.quantityTiers ?? []).map((tier) => ({
      quantity: String(tier.quantity),
      totalPrice: String(tier.totalPrice),
    }))
  );
  const [bundleProductId, setBundleProductId] = useState(
    product?.bundleProductId ?? ""
  );
  const [bundlePrice, setBundlePrice] = useState(
    product?.bundlePrice !== null && product?.bundlePrice !== undefined
      ? String(product.bundlePrice)
      : ""
  );

  const [sizeError, setSizeError] = useState<string | null>(null);
  const [colorError, setColorError] = useState<string | null>(null);
  const [offerError, setOfferError] = useState<string | null>(null);

  const partnerOptions = bundleProductOptions.filter(
    (option) => option.id !== product?.id
  );
  const selectedPartner =
    partnerOptions.find((option) => option.id === bundleProductId) ?? null;

  // --- new image files (managed so we can preview/remove before submit)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newFiles, setNewFiles] = useState<
    { file: File; url: string; color: string }[]
  >([]);

  useEffect(() => {
    return () => {
      for (const f of newFiles) URL.revokeObjectURL(f.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function syncInputFiles(next: File[]) {
    const dt = new DataTransfer();
    for (const file of next) dt.items.add(file);
    if (fileInputRef.current) fileInputRef.current.files = dt.files;
  }

  async function handleFilesSelected(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const incoming = Array.from(event.target.files ?? []);
    const valid = incoming.filter(
      (f) =>
        (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(f.type) &&
        f.size <= MAX_IMAGE_SIZE_BYTES
    );
    // Compress in the browser (downscale + WebP) before upload —
    // keeps the store light, especially on mobile.
    const compressed = await Promise.all(valid.map(compressImageFile));
    const remaining = Math.max(0, MAX_PRODUCT_IMAGES - newFiles.length);
    const appended = compressed.slice(0, remaining).map((file) => ({
      file,
      url: URL.createObjectURL(file),
      color: "",
    }));
    const merged = [...newFiles, ...appended];
    setNewFiles(merged);
    syncInputFiles(merged.map((f) => f.file));
  }

  function removeNewFile(index: number) {
    const target = newFiles[index];
    if (target) URL.revokeObjectURL(target.url);
    const next = newFiles.filter((_, i) => i !== index);
    setNewFiles(next);
    syncInputFiles(next.map((f) => f.file));
  }

  function updateNewFileColor(index: number, color: string) {
    setNewFiles((prev) =>
      prev.map((item, i) => (i === index ? { ...item, color } : item))
    );
  }

  // --- sizes editor
  function updateSizeRow(index: number, patch: Partial<SizeRow>) {
    setSizes((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function addSizeRow(size = "") {
    setSizes((rows) => [...rows, { size, stock: 0 }]);
  }

  function removeSizeRow(index: number) {
    setSizes((rows) =>
      rows.length <= 1 ? rows : rows.filter((_, i) => i !== index)
    );
  }

  function addPreset(preset: string) {
    setSizes((rows) => {
      if (rows.some((r) => r.size.toUpperCase() === preset)) return rows;
      const insertIndex = rows.findIndex((r) => r.size === "");
      if (insertIndex !== -1) {
        return rows.map((row, i) =>
          i === insertIndex ? { ...row, size: preset } : row
        );
      }
      return [...rows, { size: preset, stock: 0 }];
    });
  }

  // --- colors editor
  function updateColorRow(index: number, patch: Partial<ColorRow>) {
    setColors((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function addColorRow(color: ColorRow) {
    setColors((rows) => {
      if (rows.some((r) => r.name.trim() === color.name.trim())) return rows;
      return [...rows, color];
    });
  }

  function removeColorRow(index: number) {
    const removedName = colors[index]?.name.trim() ?? "";
    setColors((rows) => rows.filter((_, i) => i !== index));
    if (removedName) {
      setNewFiles((prev) =>
        prev.map((item) =>
          item.color === removedName ? { ...item, color: "" } : item
        )
      );
    }
  }

  // --- quantity offers editor
  function updateTierRow(index: number, patch: Partial<TierRow>) {
    setTierRows((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function addTierRow() {
    setTierRows((rows) => {
      if (rows.length >= MAX_QUANTITY_TIERS) return rows;
      const used = new Set(rows.map((row) => Number(row.quantity)));
      let nextQuantity = MIN_TIER_QUANTITY;
      while (
        nextQuantity <= MAX_TIER_QUANTITY &&
        used.has(nextQuantity)
      ) {
        nextQuantity += 1;
      }
      if (nextQuantity > MAX_TIER_QUANTITY) return rows;
      return [
        ...rows,
        { quantity: String(nextQuantity), totalPrice: "" },
      ];
    });
  }

  function removeTierRow(index: number) {
    setTierRows((rows) => rows.filter((_, i) => i !== index));
  }

  const fieldErrors = state.fieldErrors ?? {};

  const priceNumber = Number(price);
  const costNumber = Number(costPrice);
  const hasProfitInputs =
    price.trim() !== "" &&
    costPrice.trim() !== "" &&
    Number.isFinite(priceNumber) &&
    Number.isFinite(costNumber);
  const profitSummary = hasProfitInputs
    ? calcProfit(priceNumber, costNumber)
    : null;

  const combinedRegularPrice =
    selectedPartner && Number.isFinite(priceNumber) && priceNumber > 0
      ? priceNumber + selectedPartner.price
      : null;
  const parsedBundlePrice = Number(bundlePrice);
  const bundleSavings =
    combinedRegularPrice !== null &&
    bundlePrice.trim() !== "" &&
    Number.isFinite(parsedBundlePrice) &&
    parsedBundlePrice > 0
      ? combinedRegularPrice - parsedBundlePrice
      : 0;

  function validateBeforeSubmit(): boolean {
    let ok = true;

    const cleanSizes = sizes.filter((r) => r.size.trim().length > 0);
    if (cleanSizes.length === 0) {
      setSizeError("أضف مقاسًا واحدًا على الأقل");
      ok = false;
    } else if (sizes.some((r) => r.size.trim().length === 0)) {
      setSizeError("أكمل أسماء جميع المقاسات أو احذف الصفوف الفارغة");
      ok = false;
    } else {
      const upper = cleanSizes.map((r) => r.size.trim().toUpperCase());
      if (new Set(upper).size !== upper.length) {
        setSizeError("لا يمكن تكرار نفس المقاس مرتين");
        ok = false;
      } else {
        setSizeError(null);
      }
    }

    const cleanColors = colors.filter((c) => c.name.trim().length > 0);
    if (colors.length !== cleanColors.length) {
      setColorError("أكمل أسماء جميع الألوان أو احذف الصفوف الفارغة");
      ok = false;
    } else if (
      new Set(cleanColors.map((c) => c.name.trim())).size !== cleanColors.length
    ) {
      setColorError("لا يمكن تكرار نفس اللون مرتين");
      ok = false;
    } else {
      setColorError(null);
    }

    // Quantity tiers + complementary bundle
    let offersOk = true;
    setOfferError(null);
    const seenQuantities = new Set<number>();
    for (let index = 0; index < tierRows.length; index++) {
      const row = tierRows[index]!;
      const qty = Number(row.quantity);
      const total = Number(row.totalPrice);
      if (
        !Number.isInteger(qty) ||
        qty < MIN_TIER_QUANTITY ||
        qty > MAX_TIER_QUANTITY
      ) {
        setOfferError(
          `عرض الكمية ${index + 1}: عدد القطع يجب أن يكون بين ${MIN_TIER_QUANTITY} و ${MAX_TIER_QUANTITY}`
        );
        offersOk = false;
        break;
      }
      if (seenQuantities.has(qty)) {
        setOfferError("لا يمكن تكرار نفس عدد القطع في أكثر من عرض");
        offersOk = false;
        break;
      }
      seenQuantities.add(qty);
      if (row.totalPrice.trim() === "" || !Number.isFinite(total) || total <= 0) {
        setOfferError(`عرض الكمية ${index + 1}: أدخل سعرًا إجماليًا صحيحًا`);
        offersOk = false;
        break;
      }
      if (
        Number.isFinite(priceNumber) &&
        priceNumber > 0 &&
        total >= priceNumber * qty
      ) {
        setOfferError(
          `عرض الكمية ${index + 1}: السعر الإجمالي يجب أن يكون أقل من السعر العادي (${formatPrice(priceNumber * qty)})`
        );
        offersOk = false;
        break;
      }
    }
    if (offersOk) {
      const hasPartner = bundleProductId.trim().length > 0;
      const hasBundlePrice = bundlePrice.trim().length > 0;
      if (hasPartner && !hasBundlePrice) {
        setOfferError("أدخل سعر الباقة مع المنتج المرافق");
        offersOk = false;
      } else if (!hasPartner && hasBundlePrice) {
        setOfferError("اختر المنتج المرافق أولًا أو امسح سعر الباقة");
        offersOk = false;
      } else if (hasPartner && hasBundlePrice) {
        const parsedBundlePrice = Number(bundlePrice);
        if (!Number.isFinite(parsedBundlePrice) || parsedBundlePrice <= 0) {
          setOfferError("أدخل سعرًا صحيحًا لباقة المنتجين");
          offersOk = false;
        } else if (
          selectedPartner &&
          Number.isFinite(priceNumber) &&
          priceNumber > 0 &&
          parsedBundlePrice >= priceNumber + selectedPartner.price
        ) {
          setOfferError(
            `سعر الباقة يجب أن يكون أقل من سعر المنتجين معًا (${formatPrice(priceNumber + selectedPartner.price)})`
          );
          offersOk = false;
        }
      }
    }
    if (!offersOk) ok = false;

    return ok;
  }

  return (
    <form
      action={formAction}
      onSubmit={validateBeforeSubmit}
      className="space-y-6"
      noValidate
    >
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <input type="hidden" name="isActive" value={String(isActive)} />
      <input type="hidden" name="featured" value={String(featured)} />
      <input type="hidden" name="freeShipping" value={String(freeShipping)} />
      <input
        type="hidden"
        name="sizes"
        value={JSON.stringify(
          sizes.map((r) => ({
            size: r.size.trim(),
            stock: Number(r.stock) || 0,
          }))
        )}
      />
      <input
        type="hidden"
        name="colors"
        value={JSON.stringify(
          colors.map((c) => ({ name: c.name.trim(), hex: c.hex }))
        )}
      />
      <input
        type="hidden"
        name="imageColors"
        value={JSON.stringify(
          newFiles.map((f) => f.color.trim() || null)
        )}
      />
      <input
        type="hidden"
        name="quantityTiers"
        value={JSON.stringify(
          tierRows.map((row) => ({
            quantity: Number(row.quantity) || 0,
            totalPrice: Number(row.totalPrice) || 0,
          }))
        )}
      />
      <input type="hidden" name="bundleProductId" value={bundleProductId} />
      <input type="hidden" name="bundlePrice" value={bundlePrice} />

      {/* Saved banner */}
      {saved && state.status !== "error" ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-success/25 bg-success/5 px-4 py-3 text-sm font-medium text-success">
          <CheckCircle2 className="size-4.5 shrink-0" aria-hidden />
          تم حفظ المنتج بنجاح
        </div>
      ) : null}
      {warning && state.status !== "error" ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-warning/25 bg-warning/5 px-4 py-3 text-sm font-medium text-warning">
          <AlertCircle className="size-4.5 shrink-0" aria-hidden />
          تم حفظ المنتج لكن بعض الصور تعذر رفعها — أعد رفعها من قسم الصور.
        </div>
      ) : null}

      {/* Error banner */}
      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
        >
          <AlertCircle className="size-4.5 shrink-0" aria-hidden />
          {state.message}
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        {/* Main column */}
        <div className="space-y-6">
          {/* Basic info */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">البيانات الأساسية</h2>

            <Input
              label="اسم المنتج"
              name="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
              error={fieldErrors.name}
              required
              placeholder="مثال: سماعة بلوتوث لاسلكية"
            />

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="الرابط (slug)"
                name="slug"
                dir="ltr"
                className="text-left"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                error={fieldErrors.slug}
                hint="يُستخدم في رابط صفحة المنتج"
                required
              />

              <Select
                label="التصنيف"
                name="categoryId"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                error={fieldErrors.categoryId}
                required
                placeholder="اختر التصنيف"
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>

            <Textarea
              label="الوصف"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              error={fieldErrors.description}
              placeholder="وصف المنتج، المميزات، المواصفات، المحتويات..."
              className="min-h-32"
            />

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="السعر (ج.م)"
                name="price"
                type="number"
                min={1}
                step="0.01"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                error={fieldErrors.price}
                required
                placeholder="799"
              />
              <Input
                label="السعر القديم (اختياري)"
                name="oldPrice"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={oldPrice}
                onChange={(e) => setOldPrice(e.target.value)}
                error={fieldErrors.oldPrice}
                hint="اتركه فارغًا إن لم يكن هناك خصم"
                placeholder="999"
              />
            </div>
          </section>

          {/* Offers: quantity tiers + complementary product bundle */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">العروض والباقات</h2>
              <p className="mt-0.5 text-xs text-muted">
                عروض الكمية للمنتج الواحد + عرض «اشتريهم معًا» مع منتج مرافق
              </p>
            </div>

            {offerError || fieldErrors.quantityTiers ? (
              <p
                role="alert"
                className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-xs font-medium leading-6 text-danger"
              >
                {offerError ?? fieldErrors.quantityTiers}
              </p>
            ) : null}

            {/* Quantity tiers */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">عروض الكمية</h3>
                <span className="text-xs text-muted">
                  مثال: قطعتان بسعر 300 ج.م
                </span>
              </div>

              {tierRows.length > 0 ? (
                <div className="space-y-2.5">
                  {tierRows.map((row, index) => {
                    const qty = Number(row.quantity);
                    const total = Number(row.totalPrice);
                    const validQty =
                      Number.isInteger(qty) &&
                      qty >= MIN_TIER_QUANTITY &&
                      qty <= MAX_TIER_QUANTITY;
                    const validTotal =
                      row.totalPrice.trim() !== "" &&
                      Number.isFinite(total) &&
                      total > 0;
                    const regularTotal =
                      validQty &&
                      Number.isFinite(priceNumber) &&
                      priceNumber > 0
                        ? priceNumber * qty
                        : null;
                    const savings =
                      validQty &&
                      validTotal &&
                      regularTotal !== null &&
                      total < regularTotal
                        ? regularTotal - total
                        : 0;
                    const perPiece =
                      validQty && validTotal ? total / qty : null;
                    const percent =
                      savings > 0 && regularTotal
                        ? Math.round((savings / regularTotal) * 100)
                        : 0;

                    return (
                      <div
                        key={index}
                        className="rounded-lg border border-line bg-surface/60 p-3"
                      >
                        <div className="flex items-end gap-2.5">
                          <div className="w-24 shrink-0">
                            <label
                              htmlFor={`tier-quantity-${index}`}
                              className="mb-1 block text-[11px] font-medium text-muted"
                            >
                              عدد القطع
                            </label>
                            <input
                              id={`tier-quantity-${index}`}
                              type="number"
                              min={MIN_TIER_QUANTITY}
                              max={MAX_TIER_QUANTITY}
                              step={1}
                              inputMode="numeric"
                              value={row.quantity}
                              onChange={(e) =>
                                updateTierRow(index, {
                                  quantity: e.target.value,
                                })
                              }
                              className="input-base text-center font-semibold"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <label
                              htmlFor={`tier-price-${index}`}
                              className="mb-1 block text-[11px] font-medium text-muted"
                            >
                              السعر الإجمالي (ج.م)
                            </label>
                            <input
                              id={`tier-price-${index}`}
                              type="number"
                              min={0}
                              step="0.01"
                              inputMode="decimal"
                              value={row.totalPrice}
                              onChange={(e) =>
                                updateTierRow(index, {
                                  totalPrice: e.target.value,
                                })
                              }
                              placeholder="300"
                              className="input-base"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeTierRow(index)}
                            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                            aria-label={`حذف عرض الكمية رقم ${index + 1}`}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </div>
                        {validQty && validTotal && perPiece !== null ? (
                          <p className="mt-2 text-[11px] font-medium text-muted">
                            {formatPrice(perPiece)} للقطعة
                            {savings > 0 && percent > 0 ? (
                              <span className="text-brand-ink">
                                {" "}
                                — وفر {formatPrice(savings)} ({percent}%)
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-center text-xs leading-6 text-muted">
                  لا توجد عروض كمية — المنتج يُباع بسعره العادي.
                </p>
              )}

              <button
                type="button"
                onClick={addTierRow}
                disabled={tierRows.length >= MAX_QUANTITY_TIERS}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:border-brand-line hover:text-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="size-3.5" aria-hidden />
                إضافة عرض كمية
              </button>
            </div>

            {/* Complementary product bundle */}
            <div className="space-y-4 border-t border-line/70 pt-5">
              <div>
                <h3 className="text-sm font-semibold">
                  اشتريهم معًا (منتج مرافق)
                </h3>
                <p className="mt-0.5 text-xs leading-5 text-muted">
                  يظهر المنتج المرافق تحت وصف المنتج مع زر لإضافة الاثنين معًا
                  بسعر خاص.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <Select
                  id="bundle-partner-select"
                  label="المنتج المرافق (اختياري)"
                  value={bundleProductId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBundleProductId(next);
                    if (!next) setBundlePrice("");
                  }}
                  error={fieldErrors.bundleProductId}
                  options={[
                    { value: "", label: "بدون منتج مرافق" },
                    ...partnerOptions.map((option) => ({
                      value: option.id,
                      label: `${option.name} — ${formatPrice(option.price)}`,
                    })),
                  ]}
                />
                <Input
                  id="bundle-price-input"
                  label="سعر المنتجين معًا (ج.م)"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={bundlePrice}
                  onChange={(e) => setBundlePrice(e.target.value)}
                  error={fieldErrors.bundlePrice}
                  disabled={!bundleProductId}
                  placeholder="500"
                  hint={
                    selectedPartner && combinedRegularPrice !== null
                      ? `السعر العادي للمنتجين معًا ${formatPrice(combinedRegularPrice)}${
                          bundleSavings > 0
                            ? ` — هيوفر العميل ${formatPrice(bundleSavings)}`
                            : ""
                        }`
                      : "اختر المنتج المرافق أولًا"
                  }
                />
              </div>
            </div>
          </section>

          {/* Dropshipping sourcing (admin-only — never shown to customers) */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-bold">التوريد والربح</h2>
                <p className="mt-0.5 text-xs text-muted">
                  بيانات داخلية للمشرف فقط — لا تظهر للعملاء إطلاقًا
                </p>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Select
                label="منصة التوريد"
                name="platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                error={fieldErrors.platform}
                required
                placeholder="اختر المنصة"
                options={[
                  ...(platform
                    ? platforms.some((item) => item.value === platform)
                      ? []
                      : [
                          {
                            value: platform,
                            label: `${platform} (غير مدرجة في الإعدادات)`,
                          },
                        ]
                    : []),
                  ...platforms.map((item) => ({
                    value: item.value,
                    label: item.label,
                  })),
                ]}
              />
              <Input
                label="سعر التكلفة الحقيقي (ج.م)"
                name="costPrice"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                error={fieldErrors.costPrice}
                required
                hint="السعر الذي تدفعه أنت للمورد"
                placeholder="450"
              />
            </div>

            <Input
              label="رابط المورد (اختياري)"
              name="supplierUrl"
              dir="ltr"
              className="text-left"
              type="url"
              value={supplierUrl}
              onChange={(e) => setSupplierUrl(e.target.value)}
              error={fieldErrors.supplierUrl}
              hint="رابط المنتج على منصة التوريد"
              placeholder="https://..."
            />

            <Textarea
              label="ملاحظات المورد (اختياري)"
              name="supplierNote"
              value={supplierNote}
              onChange={(e) => setSupplierNote(e.target.value)}
              error={fieldErrors.supplierNote}
              placeholder="مثل: وقت الشحن، الحد الأدنى للطلب، بديل متاح..."
              className="min-h-24"
            />

            <div className="rounded-xl border border-line bg-surface px-4 py-4">
              {profitSummary ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted">سعر البيع</p>
                    <p className="mt-1 text-base font-extrabold">
                      {priceNumber.toLocaleString("en-US")} ج.م
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">الربح المتوقع</p>
                    <p
                      className={cn(
                        "mt-1 text-base font-extrabold",
                        profitSummary.profit < 0
                          ? "text-danger"
                          : "text-success"
                      )}
                    >
                      {profitSummary.profit.toLocaleString("en-US")} ج.م
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">هامش الربح</p>
                    <p
                      className={cn(
                        "mt-1 text-base font-extrabold",
                        profitSummary.marginPercent < 0
                          ? "text-danger"
                          : "text-success"
                      )}
                    >
                      {profitSummary.marginPercent}%
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-center text-xs text-muted">
                  أدخل سعر البيع وسعر التكلفة لحساب الربح والهامش تلقائيًا
                </p>
              )}
            </div>
          </section>

          {/* Attributes */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">مواصفات المنتج</h2>

            <datalist id="materials-list">
              {MATERIAL_PRESETS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <datalist id="genders-list">
              {GENDER_PRESETS.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <datalist id="fits-list">
              {FIT_PRESETS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <datalist id="usage-list">
              {USAGE_PRESETS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="الخامة"
                name="material"
                list="materials-list"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="مثال: قطن / بوليستر"
              />
              <Input
                label="الجنس"
                name="gender"
                list="genders-list"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                placeholder="رجالي / نسائي / يونيسكس"
              />
              <Input
                label="القصّة"
                name="fit"
                list="fits-list"
                value={fit}
                onChange={(e) => setFit(e.target.value)}
                placeholder="Regular / Slim / Relaxed"
              />
              <Input
                label="الاستخدام"
                name="usageNote"
                list="usage-list"
                value={usageNote}
                onChange={(e) => setUsageNote(e.target.value)}
                placeholder="مستشفيات / معامل / عيادات"
              />
            </div>
          </section>

          {/* Sizes */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">المقاسات والمخزون</h2>
              <span className="text-xs text-muted">
                المخزون إجمالي القطع المتاحة لكل مقاس
              </span>
            </div>

            <datalist id="standard-sizes">
              {STANDARD_SIZES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>

            <div className="space-y-2.5">
              {sizes.map((row, index) => (
                <div key={index} className="flex items-center gap-2.5">
                  <input
                    type="text"
                    list="standard-sizes"
                    value={row.size}
                    onChange={(e) => updateSizeRow(index, { size: e.target.value })}
                    placeholder="المقاس"
                    aria-label={`مقاس رقم ${index + 1}`}
                    className="input-base w-28 text-center font-semibold"
                  />
                  <input
                    type="number"
                    min={0}
                    value={row.stock}
                    onChange={(e) =>
                      updateSizeRow(index, {
                        stock: e.target.value === "" ? 0 : Number(e.target.value),
                      })
                    }
                    placeholder="المخزون"
                    aria-label={`مخزون المقاس رقم ${index + 1}`}
                    className="input-base flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => removeSizeRow(index)}
                    disabled={sizes.length <= 1}
                    className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-danger/5 hover:text-danger disabled:opacity-30"
                    aria-label={`حذف المقاس رقم ${index + 1}`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
            </div>

            {sizeError || fieldErrors.sizes ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {sizeError ?? fieldErrors.sizes}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {STANDARD_SIZES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => addPreset(preset)}
                  className="cursor-pointer rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:border-brand-line hover:text-brand-ink"
                >
                  + {preset}
                </button>
              ))}
              <button
                type="button"
                onClick={() => addSizeRow()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:border-brand-line hover:text-brand-ink"
              >
                <Plus className="size-3.5" aria-hidden />
                مقاس مخصص
              </button>
            </div>
          </section>

          {/* Colors */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">الألوان</h2>
              <span className="text-xs text-muted">
                اختياري — اترك القسم فارغًا إذا كان المنتج بلون واحد
              </span>
            </div>

            {colors.length > 0 ? (
              <div className="space-y-2.5">
                {colors.map((row, index) => (
                  <div key={index} className="flex items-center gap-2.5">
                    <span
                      className="size-10 shrink-0 rounded-lg border border-line"
                      style={{ backgroundColor: row.hex }}
                      aria-hidden
                    />
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateColorRow(index, { name: e.target.value })}
                      placeholder="اسم اللون"
                      aria-label={`اسم اللون رقم ${index + 1}`}
                      className="input-base flex-1"
                    />
                    <input
                      type="color"
                      value={row.hex}
                      onChange={(e) => updateColorRow(index, { hex: e.target.value })}
                      aria-label={`لون رقم ${index + 1}`}
                      className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-line bg-white p-1"
                    />
                    <button
                      type="button"
                      onClick={() => removeColorRow(index)}
                      className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                      aria-label={`حذف اللون رقم ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-center text-xs leading-6 text-muted">
                لا توجد ألوان — المنتج سيُباع بلون موحد.
              </p>
            )}

            {colorError || fieldErrors.colors ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {colorError ?? fieldErrors.colors}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => addColorRow({ name: preset.name, hex: preset.hex })}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:border-brand-line hover:text-brand-ink"
                >
                  <span
                    className="size-3.5 rounded-full border border-line"
                    style={{ backgroundColor: preset.hex }}
                    aria-hidden
                  />
                  + {preset.name}
                </button>
              ))}
            </div>
          </section>

          {/* Images */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">الصور</h2>
              <span className="text-xs text-muted">
                حتى {MAX_PRODUCT_IMAGES} صور — JPG / PNG / WebP / AVIF — بحد
                أقصى 4MB للصورة
              </span>
            </div>

            {/* Existing images (edit mode) */}
            {mode === "edit" && product ? (
              <ImageManager images={product.images} colors={product.colors} />
            ) : null}

            {/* Upload zone */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                name="images"
                multiple
                accept={ACCEPTED_IMAGE_TYPES.join(",")}
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-surface px-6 py-8 text-center transition-colors hover:border-brand-line"
              >
                <Plus className="size-6 text-brand-ink" aria-hidden />
                <span className="text-sm font-semibold">
                  {mode === "edit" ? "إضافة صور جديدة" : "اختر صور المنتج"}
                </span>
                <span className="text-xs text-muted">
                  صور بخلفية نظيفة وإضاءة احترافية تعطي أفضل نتيجة
                </span>
              </button>

              {newFiles.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-start gap-3">
                  {newFiles.map((f, index) => (
                    <div key={f.url} className="w-20 shrink-0">
                      <div className="group relative aspect-[4/5] w-20 overflow-hidden rounded-lg border border-line">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={f.url}
                          alt={f.file.name}
                          className="size-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => removeNewFile(index)}
                          className="absolute inset-0 grid cursor-pointer place-items-center bg-white/80 text-danger opacity-0 transition-opacity group-hover:opacity-100"
                          aria-label={`إزالة ${f.file.name}`}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                      <select
                        value={f.color}
                        onChange={(e) =>
                          updateNewFileColor(index, e.target.value)
                        }
                        disabled={colors.length === 0}
                        aria-label={`لون الصورة الجديدة ${index + 1}`}
                        title="ربط الصورة بلون معين — تظهر فقط عند اختيار هذا اللون"
                        className="input-base mt-1.5 h-8 px-1.5 py-1 text-[11px]"
                      >
                        <option value="">
                          {colors.length === 0 ? "أضف ألوانًا أولًا" : "بدون لون"}
                        </option>
                        {colors.map((color) => (
                          <option key={color.name} value={color.name.trim()}>
                            {color.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          {/* Product videos */}
          <section className="card-surface space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">فيديوهات المنتج</h2>
              <span className="text-xs text-muted">
                اختيارية — تظهر في معرض المنتج
              </span>
            </div>
            {mode === "edit" && product ? (
              <VideoManager productId={product.id} videos={product.videos} />
            ) : (
              <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-center text-xs leading-6 text-muted">
                احفظ المنتج أولًا ثم أضف الفيديو من صفحة التعديل.
              </p>
            )}
          </section>
        </div>

        {/* Side column */}
        <aside className="space-y-6">
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">الحالة والتمييز</h2>
            <Switch
              checked={isActive}
              onChange={setIsActive}
              label="نشط في المتجر"
              description="المنتجات غير النشطة لا تظهر للعملاء"
            />
            <div className="border-t border-line/70 pt-5">
              <Switch
                checked={featured}
                onChange={setFeatured}
                label="منتج مميز"
                description="يظهر في قسم «الأكثر مبيعًا» بالصفحة الرئيسية"
              />
            </div>
            <div className="border-t border-line/70 pt-5">
              <Switch
                checked={freeShipping}
                onChange={setFreeShipping}
                label="شحن مجاني لهذا المنتج"
                description="لو كل منتجات الطلب عليها شحن مجاني، الشحن يبقى مجاني للطلب كله — وتكلفة الشحن تُخصم من صافي الربح"
              />
            </div>
          </section>

          <section className="card-surface space-y-4 p-5 sm:p-6">
            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={isPending}
            >
              {mode === "create" ? "إنشاء المنتج" : "حفظ التغييرات"}
            </Button>
            <p className="text-center text-xs leading-6 text-muted">
              {mode === "create"
                ? "بعد إنشاء المنتج ستُنقل لصفحة التعديل لإدارة الصور"
                : "سيتم حفظ التعديلات وتحديث المتجر فورًا"}
            </p>
          </section>
        </aside>
      </div>
    </form>
  );
}
