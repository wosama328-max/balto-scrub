"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ShoppingCart } from "lucide-react";
import { Price } from "@/components/ui/price";
import { WishlistButton } from "@/components/products/wishlist-button";
import { useToast } from "@/components/ui/toast";
import { cartStore } from "@/lib/cart/store";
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
    });
    toast({
      variant: "success",
      title: "تمت الإضافة إلى السلة",
      description: `${product.name} — مقاس ${selected.size}`,
    });
  }

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white transition-shadow hover:shadow-card-hover">
      {/* Image */}
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-[4/5] overflow-hidden bg-surface"
        aria-label={product.name}
      >
        <WishlistButton
          productId={product.id}
          slug={product.slug}
          name={product.name}
          image={product.imageUrl}
          floating
        />
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.name}
            fill
            priority={priority}
            sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center bg-surface p-6">
            <Image
              src="/logo-official.jpg"
              alt={product.name}
              width={96}
              height={70}
              priority={priority}
              className="w-auto rounded-md opacity-80"
            />
          </span>
        )}

        {product.hasDiscount ? (
          <span className="absolute top-3 start-3 rounded-md bg-brand px-2 py-1 text-xs font-bold text-ink">
            خصم {product.discountPercent}%
          </span>
        ) : null}

        {!product.inStock ? (
          <span className="absolute inset-0 grid place-items-center bg-white/70">
            <span className="rounded-lg border border-line bg-white px-4 py-1.5 text-sm font-semibold text-muted">
              نفدت الكمية
            </span>
          </span>
        ) : null}
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
        <Link
          href={`/products/${product.slug}`}
          className="line-clamp-1 font-semibold leading-6 text-ink transition-colors hover:text-brand-ink"
        >
          {product.name}
        </Link>

        <p className="line-clamp-1 text-xs text-muted">
          {[product.category?.name, product.material]
            .filter(Boolean)
            .join(" · ")}
        </p>

        <Price price={product.price} oldPrice={product.oldPrice} />

        {/* Colors hint — desktop only (kept compact on mobile) */}
        {product.colors.length > 0 ? (
          <div
            className="hidden items-center gap-1.5 sm:flex"
            aria-label="الألوان المتاحة"
          >
            {product.colors.slice(0, 5).map((color) => (
              <span
                key={color.id}
                className="size-4 rounded-full border border-line"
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

        {/* Sizes — desktop only (choose size on the product page/mobile) */}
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
                  "cursor-pointer rounded-md border px-2 py-1 text-xs font-semibold transition-colors",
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

        {/* Action */}
        <div className="mt-auto pt-2">
          {needsOptions ? (
            <Link
              href={`/products/${product.slug}`}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line bg-white text-sm font-bold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              اختر اللون والمقاس
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              disabled={!anyInStock}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand text-sm font-bold text-ink transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingCart className="size-4" aria-hidden />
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
}: {
  products: ProductSummary[];
  /** How many leading cards to eager-load (above-the-fold rows only). */
  eagerCount?: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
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
