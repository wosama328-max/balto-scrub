"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Price } from "@/components/ui/price";
import { Skeleton } from "@/components/ui/skeleton";
import { useWishlist, wishlistStore } from "@/lib/wishlist/store";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { getWishlistProductsAction } from "@/actions/wishlist";
import type { ProductSummary } from "@/lib/db/types";

type WishlistProduct = Pick<
  ProductSummary,
  "id" | "slug" | "name" | "imageUrl" | "price" | "oldPrice" | "hasDiscount" | "inStock"
>;

export function WishlistView() {
  const { items } = useWishlist();
  const [products, setProducts] = useState<WishlistProduct[] | null>(null);
  const [loading, setLoading] = useState(false);

  // Re-fetch whenever the stored wishlist changes.
  useEffect(() => {
    if (items.length === 0) {
      setProducts([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getWishlistProductsAction(items.map((i) => i.productId))
      .then((result) => {
        if (!cancelled) setProducts(result);
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [items]);

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-white px-6 py-16 text-center">
        <Heart className="mx-auto size-10 text-muted/40" aria-hidden />
        <p className="mt-4 font-bold">مفضلتك فاضية</p>
        <p className="mt-2 text-sm leading-7 text-muted">
          اضغط على القلب في أي منتج لحفظه هنا والرجوع له لاحقًا.
        </p>
        <Link
          href="/products"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          تصفح المنتجات
        </Link>
      </div>
    );
  }

  if (loading || products === null) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.productId}
            className="overflow-hidden rounded-xl border border-line bg-white"
          >
            <Skeleton className="aspect-[4/5] w-full" />
            <div className="space-y-2 p-4">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
        <p className="font-bold">المنتجات المحفوظة لم تعد متاحة</p>
        <p className="mt-2 text-sm text-muted">
          امسحها من المفضلة أو تصفح الجديد.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {products.map((product) => {
        const saved = items.find((i) => i.productId === product.id);
        return (
          <div
            key={product.id}
            className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white"
          >
            <Link
              href={`/products/${product.slug}`}
              className="relative block aspect-[4/5] overflow-hidden bg-surface"
              aria-label={product.name}
            >
              {product.imageUrl ? (
                <Image
                  src={product.imageUrl}
                  alt={product.name}
                  fill
                  sizes="(max-width: 768px) 50vw, 25vw"
                  className="object-contain transition-transform duration-500 group-hover:scale-[1.03]"
                />
              ) : (
                <span className="absolute inset-0 grid place-items-center text-xs text-muted">
                  {product.name}
                </span>
              )}
              {!product.inStock ? (
                <span className="absolute inset-0 grid place-items-center bg-white/70">
                  <span className="rounded-lg border border-line bg-white px-4 py-1.5 text-sm font-semibold text-muted">
                    نفدت الكمية
                  </span>
                </span>
              ) : null}
            </Link>

            <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
              <Link
                href={`/products/${product.slug}`}
                className="line-clamp-1 font-semibold text-ink transition-colors hover:text-brand-ink"
              >
                {product.name}
              </Link>
              <Price price={product.price} oldPrice={product.oldPrice} />
              <div className="mt-auto flex items-center gap-2 pt-2">
                <Button
                  variant="secondary"
                  className="h-9 flex-1"
                  onClick={() => {
                    if (!saved) return;
                    wishlistStore.removeItem(product.id);
                    trackAnalyticsEvent({
                      eventType: "remove_from_wishlist",
                      productId: product.id,
                      productSlug: product.slug,
                      value: product.price,
                      metadata: {
                        productName: product.name,
                        slug: product.slug,
                        price: product.price,
                      },
                    });
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                  إزالة
                </Button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
