"use client";

import Image from "next/image";
import { useState } from "react";
import { Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useProductColor } from "@/components/products/product-color-context";
import { cartStore } from "@/lib/cart/store";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { pickImageForColor } from "@/lib/product-colors";
import { roundMoney } from "@/lib/offers";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductDetails, ProductSummary } from "@/lib/db/types";

/**
 * "اشتريهم معًا" — complementary product card shown under the product
 * description. Adds one of each product to the cart; the pair price is
 * applied automatically by the pricing engine (and by create_order RPC).
 */
export function BundleRecommendation({
  product,
  partner,
  bundlePrice,
}: {
  product: ProductDetails;
  partner: ProductSummary;
  bundlePrice: number;
}) {
  const { toast } = useToast();
  const { selectedColor, selectedSize } = useProductColor();
  const [partnerSize, setPartnerSize] = useState<string | null>(() => {
    const inStock = partner.sizes.find((s) => s.stock > 0);
    return inStock?.size ?? partner.sizes[0]?.size ?? null;
  });

  const mainSizeRow =
    product.sizes.find((s) => s.size === selectedSize) ?? null;
  const partnerSizeRow =
    partner.sizes.find((s) => s.size === partnerSize) ?? null;

  const mainImage =
    pickImageForColor(product.images, selectedColor)?.url ?? product.imageUrl;
  const regularTotal = roundMoney(product.price + partner.price);
  const savings = Math.max(0, roundMoney(regularTotal - bundlePrice));
  const discountPercent =
    regularTotal > 0
      ? Math.round((savings / regularTotal) * 100)
      : 0;

  const canBuy = product.inStock && partner.inStock;

  function handleAddBoth() {
    if (!selectedSize || !mainSizeRow || mainSizeRow.stock <= 0) {
      toast({
        variant: "error",
        title: `يرجى اختيار مقاس ${product.name} أولًا`,
      });
      document.getElementById("product-buy-box")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }
    if (!partnerSize || !partnerSizeRow || partnerSizeRow.stock <= 0) {
      toast({
        variant: "error",
        title: `يرجى اختيار مقاس ${partner.name} أولًا`,
      });
      return;
    }

    cartStore.addItem({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: mainImage,
      size: mainSizeRow.size,
      color: selectedColor,
      price: product.price,
      quantity: 1,
      maxStock: mainSizeRow.stock,
      freeShipping: product.freeShipping,
      quantityTiers: product.quantityTiers,
      bundleProductId: product.bundleProductId,
      bundlePrice: product.bundlePrice,
    });
    cartStore.addItem({
      productId: partner.id,
      slug: partner.slug,
      name: partner.name,
      image: partner.imageUrl,
      size: partnerSizeRow.size,
      color: null,
      price: partner.price,
      quantity: 1,
      maxStock: partnerSizeRow.stock,
      freeShipping: partner.freeShipping,
      quantityTiers: partner.quantityTiers,
      bundleProductId: partner.bundleProductId,
      bundlePrice: partner.bundlePrice,
    });

    trackAnalyticsEvent({
      eventType: "add_to_cart",
      productId: product.id,
      productSlug: product.slug,
      value: bundlePrice,
      metadata: {
        productName: product.name,
        slug: product.slug,
        price: product.price,
        quantity: 1,
        size: mainSizeRow.size,
        color: selectedColor,
        bundleProductId: partner.id,
        bundlePrice,
        items: [
          {
            id: product.id,
            name: product.name,
            price: product.price,
            quantity: 1,
            size: mainSizeRow.size,
            color: selectedColor,
          },
          {
            id: partner.id,
            name: partner.name,
            price: partner.price,
            quantity: 1,
            size: partnerSizeRow.size,
            color: null,
          },
        ],
      },
    });

    toast({
      variant: "success",
      title: "تمت إضافة المنتجين إلى السلة",
      description: `بسعر الباقة ${formatPrice(bundlePrice)} بدل ${formatPrice(regularTotal)}`,
    });
  }

  return (
    <section aria-label="عرض المنتجين معًا" className="mt-7 border-t border-line pt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-ink">اشتريهم معًا</h2>
          <p className="mt-0.5 text-xs text-muted">
            منتجان يكمّلان بعضهما بسعر خاص
          </p>
        </div>
        {discountPercent > 0 ? (
          <span className="rounded-md bg-brand px-2 py-0.5 text-[11px] font-extrabold text-ink">
            وفر {discountPercent}%
          </span>
        ) : null}
      </div>

      <div className="rounded-xl border border-line bg-white p-3.5 sm:p-5">
        {/* Products */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
          <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:text-start">
            <div className="relative aspect-square w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface sm:w-20">
              {mainImage ? (
                <Image
                  src={mainImage}
                  alt={product.name}
                  fill
                  sizes="80px"
                  className="object-contain"
                />
              ) : (
                <Image
                  src="/bitora-mark-v2.png"
                  alt={product.name}
                  width={40}
                  height={40}
                  className="absolute inset-0 m-auto object-contain opacity-80"
                />
              )}
            </div>
            <div className="min-w-0 w-full">
              <p className="line-clamp-2 text-[11px] font-semibold leading-4 sm:text-xs">
                {product.name}
              </p>
              <p className="mt-1 text-[11px] text-muted sm:text-xs">
                {formatPrice(product.price)}
              </p>
            </div>
          </div>

          <Plus className="size-4 shrink-0 text-muted" aria-hidden />

          <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:text-start">
            <div className="relative aspect-square w-16 shrink-0 overflow-hidden rounded-lg border border-line bg-surface sm:w-20">
              {partner.imageUrl ? (
                <Image
                  src={partner.imageUrl}
                  alt={partner.name}
                  fill
                  sizes="80px"
                  className="object-contain"
                />
              ) : (
                <Image
                  src="/bitora-mark-v2.png"
                  alt={partner.name}
                  width={40}
                  height={40}
                  className="absolute inset-0 m-auto object-contain opacity-80"
                />
              )}
            </div>
            <div className="min-w-0 w-full">
              <p className="line-clamp-2 text-[11px] font-semibold leading-4 sm:text-xs">
                {partner.name}
              </p>
              <p className="mt-1 text-[11px] text-muted sm:text-xs">
                {formatPrice(partner.price)}
              </p>
            </div>
          </div>
        </div>

        {/* Partner size — only when the partner has multiple sizes */}
        {partner.sizes.length > 1 ? (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-ink">
              مقاس {partner.name}
            </p>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label={`مقاس ${partner.name}`}
            >
              {partner.sizes.map((s) => {
                const isSelected = partnerSize === s.size;
                const disabled = s.stock <= 0;
                return (
                  <button
                    key={s.size}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={disabled}
                    onClick={() => setPartnerSize(s.size)}
                    className={cn(
                      "min-w-10 cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors",
                      isSelected
                        ? "border-brand-ink bg-brand-soft text-brand-ink"
                        : "border-line text-ink/70 hover:border-brand-line hover:text-brand-ink",
                      disabled &&
                        "cursor-not-allowed border-line/60 text-muted/50 line-through hover:border-line/60"
                    )}
                  >
                    {s.size}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Price + action */}
        <div className="mt-4 flex flex-col gap-3 border-t border-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] text-muted">سعر المنتجين معًا</p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <span className="text-xl font-extrabold text-brand-ink">
                {formatPrice(bundlePrice)}
              </span>
              {savings > 0 ? (
                <s className="text-xs text-muted">
                  {formatPrice(regularTotal)}
                </s>
              ) : null}
              {savings > 0 ? (
                <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand-ink">
                  وفر {formatPrice(savings)}
                </span>
              ) : null}
            </div>
            {product.sizes.length > 1 && !selectedSize ? (
              <p className="mt-1.5 text-[11px] text-muted">
                اختر مقاس {product.name} من خيارات الشراء لإضافة الباقة
              </p>
            ) : null}
          </div>

          <Button
            type="button"
            size="md"
            onClick={handleAddBoth}
            disabled={!canBuy}
            className="w-full shrink-0 sm:w-auto"
          >
            <ShoppingCart aria-hidden />
            أضف الاثنين للسلة
          </Button>
        </div>

        {!canBuy ? (
          <p className="mt-3 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2 text-center text-xs font-medium text-danger">
            أحد المنتجين غير متوفر حاليًا
          </p>
        ) : null}
      </div>
    </section>
  );
}
