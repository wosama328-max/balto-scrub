"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuantitySelector } from "@/components/ui/quantity-selector";
import { useToast } from "@/components/ui/toast";
import { cartStore } from "@/lib/cart/store";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { pickImageForColor } from "@/lib/product-colors";
import { useProductColor } from "@/components/products/product-color-context";
import { productOfferPrice, roundMoney } from "@/lib/offers";
import { MAX_QTY_PER_LINE } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { formatNumber, formatPrice } from "@/lib/format";
import type { ProductDetails } from "@/lib/db/types";

function quantityLabel(quantity: number): string {
  if (quantity === 1) return "قطعة واحدة";
  if (quantity === 2) return "قطعتان";
  return `${formatNumber(quantity)} قطع`;
}

export function AddToCartPanel({ product }: { product: ProductDetails }) {
  const router = useRouter();
  const { toast } = useToast();
  const { selectedColor, setSelectedColor, selectedSize, setSelectedSize } =
    useProductColor();
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(false);

  const selected = useMemo(
    () => product.sizes.find((s) => s.size === selectedSize) ?? null,
    [product.sizes, selectedSize]
  );

  const anyInStock = product.sizes.some((s) => s.stock > 0);
  const maxQuantity = selected
    ? Math.min(selected.stock, MAX_QTY_PER_LINE)
    : MAX_QTY_PER_LINE;
  const tiers = product.quantityTiers;
  const hasTiers = tiers.length > 0;

  const currentTotal = productOfferPrice(product.price, quantity, tiers);
  const regularTotal = roundMoney(product.price * quantity);
  const savings = Math.max(0, roundMoney(regularTotal - currentTotal));

  const quantityOptions = useMemo(
    () => [
      {
        quantity: 1,
        totalPrice: product.price,
        label: quantityLabel(1),
      },
      ...tiers.map((tier) => ({
        quantity: tier.quantity,
        totalPrice: tier.totalPrice,
        label: quantityLabel(tier.quantity),
      })),
    ],
    [product.price, tiers]
  );

  function addToCart(): boolean {
    if (!selectedSize || !selected) {
      setSizeError(true);
      toast({
        variant: "error",
        title: "يرجى اختيار المقاس أولًا",
      });
      return false;
    }
    setSizeError(false);
    const lineTotal = productOfferPrice(product.price, quantity, tiers);
    cartStore.addItem({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image:
        pickImageForColor(product.images, selectedColor)?.url ??
        product.imageUrl,
      size: selected.size,
      color: selectedColor,
      price: product.price,
      quantity,
      maxStock: selected.stock,
      freeShipping: product.freeShipping,
      quantityTiers: product.quantityTiers,
      bundleProductId: product.bundleProductId,
      bundlePrice: product.bundlePrice,
    });
    trackAnalyticsEvent({
      eventType: "add_to_cart",
      productId: product.id,
      productSlug: product.slug,
      value: lineTotal,
      metadata: {
        productName: product.name,
        slug: product.slug,
        price: product.price,
        quantity,
        size: selected.size,
        color: selectedColor,
      },
    });
    return true;
  }

  function handleAdd() {
    if (addToCart()) {
      const showSize =
        product.sizes.length > 1 || selectedSize !== "قياسي";
      toast({
        variant: "success",
        title: "تمت الإضافة إلى السلة",
        description: `${product.name}${showSize ? ` — مقاس ${selectedSize}` : ""}${selectedColor ? ` — ${selectedColor}` : ""}`,
      });
    }
  }

  function handleBuyNow() {
    if (addToCart()) {
      router.push("/checkout");
    }
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Colors */}
      {product.colors.length > 0 ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-sm font-semibold">
              اللون:{" "}
              <span className="text-muted">{selectedColor ?? "—"}</span>
            </p>
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="الألوان المتاحة"
          >
            {product.colors.map((color) => {
              const isSelected = selectedColor === color.name;
              return (
                <button
                  key={color.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedColor(color.name)}
                  title={color.name}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg border py-1.5 pe-3 ps-1.5 text-sm font-medium transition-colors",
                    isSelected
                      ? "border-brand-ink bg-brand-soft text-brand-ink"
                      : "border-line text-ink/70 hover:border-brand-line"
                  )}
                >
                  <span
                    className="size-5 rounded-full border border-line"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden
                  />
                  {color.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Sizes — hidden when the product has a single option */}
      {product.sizes.length > 1 ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-sm font-semibold">
              المقاس
              <span className="ms-1 text-danger" aria-hidden>
                *
              </span>
            </p>
            {selected ? (
              selected.stock > 0 ? (
                <p
                  className={cn(
                    "text-xs font-medium",
                    selected.stock <= 3 ? "text-warning" : "text-success"
                  )}
                >
                  {selected.stock <= 3
                    ? `كمية محدودة — تبقى ${formatNumber(selected.stock)} قطع`
                    : "متوفر"}
                </p>
              ) : (
                <p className="text-xs font-medium text-danger">نفدت الكمية</p>
              )
            ) : null}
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="المقاسات المتاحة"
          >
            {product.sizes.map((s) => {
              const isSelected = selectedSize === s.size;
              const disabled = s.stock <= 0;
              return (
                <button
                  key={s.size}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => {
                    setSelectedSize(s.size);
                    setSizeError(false);
                    setQuantity(1);
                  }}
                  className={cn(
                    "min-w-12 cursor-pointer rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors",
                    isSelected
                      ? "border-brand-ink bg-brand-soft text-brand-ink"
                      : "border-line text-ink/70 hover:border-brand-line hover:text-brand-ink",
                    disabled &&
                      "cursor-not-allowed border-line/60 text-muted/50 line-through hover:border-line/60",
                    sizeError && !isSelected && "border-danger/50"
                  )}
                >
                  {s.size}
                </button>
              );
            })}
          </div>

          {sizeError ? (
            <p role="alert" className="mt-2 text-xs font-medium text-danger">
              يرجى اختيار المقاس قبل الإضافة إلى السلة
            </p>
          ) : null}
        </div>
      ) : selected ? (
        <p
          className={cn(
            "text-xs font-medium",
            selected.stock <= 0
              ? "text-danger"
              : selected.stock <= 3
                ? "text-warning"
                : "text-success"
          )}
        >
          {selected.stock <= 0
            ? "نفدت الكمية"
            : selected.stock <= 3
              ? `كمية محدودة — تبقى ${formatNumber(selected.stock)} قطع`
              : "متوفر"}
        </p>
      ) : null}

      {/* Quantity offers */}
      {hasTiers ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">عروض الكمية</p>
            <p className="text-xs text-muted">اختَر العرض المناسب ووفّر أكتر</p>
          </div>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="عروض الكمية"
          >
            {quantityOptions.map((option) => {
              const isSelected = quantity === option.quantity;
              const disabled = option.quantity > maxQuantity;
              const optionRegular = roundMoney(
                product.price * option.quantity
              );
              const optionSavings = Math.max(
                0,
                roundMoney(optionRegular - option.totalPrice)
              );
              const optionPercent =
                optionRegular > 0
                  ? Math.round((optionSavings / optionRegular) * 100)
                  : 0;
              const perPiece = roundMoney(
                option.totalPrice / option.quantity
              );
              return (
                <button
                  key={option.quantity}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => setQuantity(option.quantity)}
                  className={cn(
                    "relative flex cursor-pointer flex-col rounded-lg border p-3 text-start transition-colors",
                    isSelected
                      ? "border-brand-ink bg-brand-soft"
                      : "border-line bg-white hover:border-brand-line",
                    disabled &&
                      "cursor-not-allowed border-line/60 opacity-50 hover:border-line/60"
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "text-xs font-bold",
                        isSelected ? "text-brand-ink" : "text-ink"
                      )}
                    >
                      {option.label}
                    </span>
                    {optionPercent > 0 ? (
                      <span className="rounded bg-brand px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                        -{optionPercent}%
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 text-base font-extrabold text-brand-ink">
                    {formatPrice(option.totalPrice)}
                  </span>
                  <span className="mt-0.5 text-[11px] leading-4 text-muted">
                    {optionSavings > 0
                      ? `وفر ${formatPrice(optionSavings)} — ${formatPrice(perPiece)} للقطعة`
                      : `${formatPrice(perPiece)} للقطعة`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Quantity */}
      <div>
        {hasTiers ? (
          <p className="mb-2.5 text-sm font-semibold">أو حدد الكمية</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <QuantitySelector
            value={quantity}
            onChange={setQuantity}
            max={maxQuantity}
            ariaLabel="كمية المنتج"
          />
          <span className="text-xs text-muted">
            الحد الأقصى {formatNumber(maxQuantity)} قطع
          </span>
        </div>
      </div>

      {/* Live line total for offer quantities */}
      {hasTiers ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-line bg-brand-soft/60 px-4 py-3">
          <span className="text-sm font-medium text-ink/75">
            إجمالي {quantityLabel(quantity)}
          </span>
          <span className="flex items-baseline gap-2">
            {savings > 0 ? (
              <s className="text-xs text-muted">
                {formatPrice(regularTotal)}
              </s>
            ) : null}
            <span className="text-lg font-extrabold text-brand-ink">
              {formatPrice(currentTotal)}
            </span>
          </span>
        </div>
      ) : null}

      {/* Actions */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button
          variant="secondary"
          size="lg"
          onClick={handleAdd}
          disabled={!anyInStock}
        >
          <ShoppingCart aria-hidden />
          أضف للسلة
        </Button>
        <Button size="lg" onClick={handleBuyNow} disabled={!anyInStock}>
          <Zap aria-hidden />
          اشترِ الآن
        </Button>
      </div>

      {!anyInStock ? (
        <p className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-center text-sm font-medium text-danger">
          هذا المنتج غير متوفر حاليًا — تابعنا قريبًا
        </p>
      ) : null}
    </div>
  );
}
