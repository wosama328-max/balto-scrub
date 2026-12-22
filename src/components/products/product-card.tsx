"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ShoppingCart, Truck } from "lucide-react";
import { Price } from "@/components/ui/price";
import { WishlistButton } from "@/components/products/wishlist-button";
import { useToast } from "@/components/ui/toast";
import { cartStore } from "@/lib/cart/store";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { cn } from "@/lib/utils";
import type { ProductSummary } from "@/lib/db/types";

export function ProductCard({
  product,
  priority = false,
}: {
  product: ProductSummary;
  /** true for the first cards above the fold (LCP candidates). */
  priority?: boolean;
}) {
  const { toast } = useToast();
  const [selectedSize, setSelectedSize] = useState<string | null>(
    product.sizes.find((s) => s.stock > 0)?.size ?? null
  );

  const selected = product.sizes.find((s) => s.size === selectedSize) ?? null;
  const anyInStock = product.sizes.some((s) => s.stock > 0);
  // Products with color options need the product page for a full choice.
  const needsOptions = product.colors.length > 0;

  function handleAdd() {
    if (!selectedSize || !selected) {
      toast({
        variant: "error",
        title: "يرجى اختيار المقاس أولًا",
      });
      return;
    }
    cartStore.addItem({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.imageUrl,
      size: selected.size,
      color: null,
      price: product.price,
      quantity: 1,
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
      value: product.price,
      metadata: {
        productName: product.name,
        slug: product.slug,
        price: product.price,
        quantity: 1,
        size: selected.size,
        color: null,
      },
    });
    toast({
      variant: "success",
      title: "تمت الإضافة إلى السلة",
      description: `${product.name} — مقاس ${selected.size}`,
    });
  }

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white transition-all duration-300 hover:border-brand-line hover:shadow-card-hover">
      {/* Image */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-surface"
        aria-label={product.name}
      >
        <WishlistButton
          productId={product.id}
          slug={product.slug}
          name={product.name}
          image={product.imageUrl}
          price={product.price}
          floating
        />
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name}
            fill
            preload={priority}
            sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1280px) 25vw, 20vw"
            className="object-contain transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-surface p-6">
            <Image
              src="/bitora-mark-v2.png"
              alt={product.name}
              width={96}
              height={96}
              preload={priority}
              className="h-auto w-24 rounded-md object-contain opacity-80"
            />
          </span>
        )}

        {product.hasDiscount ? (
          <span className="absolute top-2 start-2 z-10 rounded-md bg-brand px-2 py-0.5 text-[10px] font-extrabold text-ink shadow-sm">
            خصم {product.discountPercent}%
          </span>
        ) : null}

        {!product.inStock ? (
          <span className="absolute inset-0 grid place-items-center bg-white/70">
            <span className="rounded-md border border-line bg-white px-3 py-1 text-xs font-semibold text-muted">
              نفدت الكمية
            </span>
          </span>
        ) : null}
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-3.5">
        <Link
          href={`/products/${product.slug}`}
          className="line-clamp-2 min-h-10 text-[13px] font-semibold leading-5 text-ink transition-colors hover:text-brand-ink sm:text-sm"
        >
          {product.name}
        </Link>

        <p className="line-clamp-1 text-[11px] leading-4 text-muted">
          {[product.category?.name, product.material]
            .filter(Boolean)
            .join(" · ")}
        </p>

        <Price
          price={product.price}
          oldPrice={product.oldPrice}
          size="sm"
          className="mt-0.5"
        />

        {product.freeShipping ? (
          <span className="inline-flex w-fit items-center gap-1 rounded-md bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand-ink">
            <Truck className="size-3" aria-hidden />
            شحن مجاني
          </span>
        ) : null}

        {/* Colors hint — desktop only (kept compact on mobile) */}
        {product.colors.length > 0 ? (
          <div
            className="hidden items-center gap-1.5 sm:flex"
            aria-label="الألوان المتاحة"
          >
            {product.colors.slice(0, 5).map((color) => (
              <span
                key={color.id}
                className="size-3.5 rounded-full border border-line"
                style={{ backgroundColor: color.hex }}
                title={color.name}
              />
            ))}
            {product.colors.length > 5 ? (
              <span className="text-[11px] text-muted">
                +{product.colors.length - 5}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Sizes — hidden when the product has a single option */}
        {product.sizes.length > 1 ? (
          <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
            {product.sizes.slice(0, 6).map((s) => {
              const isSelected = selectedSize === s.size;
              const disabled = s.stock <= 0;
              return (
                <button
                  key={s.size}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedSize(s.size)}
                  aria-pressed={isSelected}
                  className={cn(
                    "cursor-pointer rounded-md border px-1.5 py-0.5 text-[11px] font-semibold transition-colors",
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
        ) : null}

        {/* Action */}
        <div className="mt-auto pt-2">
          {needsOptions ? (
            <Link
              href={`/products/${product.slug}`}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-white text-xs font-bold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              اختر المواصفات
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              disabled={!anyInStock}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand text-xs font-bold text-ink transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingCart className="size-3.5" aria-hidden />
              أضف للسلة
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProductGrid({
  products,
  eagerCount = 0,
  columnsClassName = "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5",
}: {
  products: ProductSummary[];
  /** How many leading cards to eager-load (above-the-fold rows only). */
  eagerCount?: number;
  /** Override responsive column counts when embedded in a narrow column. */
  columnsClassName?: string;
}) {
  return (
    <div className={cn("grid gap-3 sm:gap-4", columnsClassName)}>
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          priority={index < eagerCount}
        />
      ))}
    </div>
  );
}
