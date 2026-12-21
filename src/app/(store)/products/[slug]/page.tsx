import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Truck } from "lucide-react";
import { ProductGallery } from "@/components/products/product-gallery";
import { AddToCartPanel } from "@/components/products/add-to-cart-panel";
import { ProductColorProvider } from "@/components/products/product-color-context";
import { ProductGrid } from "@/components/products/product-card";
import { ProductReviews } from "@/components/products/product-reviews";
import { WishlistButton } from "@/components/products/wishlist-button";
import { ProductViewTracker } from "@/components/analytics/product-view-tracker";
import { Price } from "@/components/ui/price";
import { Badge } from "@/components/ui/badge";
import { getProductBySlug, getRelatedProducts } from "@/lib/db/products";
import { getApprovedReviews, getReviewSummary } from "@/lib/db/reviews";
import { getSiteUrl } from "@/lib/env";
import { SITE } from "@/lib/constants";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

// Next.js passes route params percent-encoded (Arabic slugs arrive as %D9%85...).
function decodeSlug(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = decodeSlug(rawSlug);
  const product = await getProductBySlug(slug);

  if (!product) {
    return { title: "المنتج غير موجود" };
  }

  return {
    title: product.name,
    description:
      product.description?.slice(0, 160) ??
      `اشترِ ${product.name} من ${SITE.name} — دفع عند الاستلام وشحن لكل محافظات مصر.`,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name,
      description: product.description?.slice(0, 200) ?? undefined,
      images: product.imageUrl ? [{ url: product.imageUrl }] : undefined,
      type: "website",
    },
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug: rawSlug } = await params;
  const slug = decodeSlug(rawSlug);
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  const related = await getRelatedProducts(
    product.id,
    product.category?.id ?? null,
    4
  );
  const [reviews, summary] = await Promise.all([
    getApprovedReviews(product.id),
    getReviewSummary(product.id),
  ]);
  const siteUrl = getSiteUrl();

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    image: product.images.map((img) => img.url),
    sku: product.id,
    brand: { "@type": "Brand", name: SITE.name },
    ...(summary.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: summary.average,
            reviewCount: summary.count,
          },
        }
      : {}),
    offers: {
      "@type": "Offer",
      url: `${siteUrl}/products/${product.slug}`,
      priceCurrency: "EGP",
      price: product.price,
      availability: product.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };

  // Product attributes (النوع / المادة / اللون / الخيارات / النمط / الفئة / الاستخدام)
  const attributes: { label: string; value: string }[] = [];
  if (product.category) attributes.push({ label: "النوع", value: product.category.name });
  if (product.material) attributes.push({ label: "المادة", value: product.material });
  if (product.colors.length > 0)
    attributes.push({ label: "اللون", value: product.colors.map((c) => c.name).join(" / ") });
  if (product.sizes.length > 0) {
    const onlyStandard =
      product.sizes.length === 1 && product.sizes[0]?.size === "قياسي";
    if (!onlyStandard) {
      attributes.push({
        label: "الخيارات",
        value: product.sizes.map((s) => s.size).join(" / "),
      });
    }
  }
  if (product.fit) attributes.push({ label: "النمط", value: product.fit });
  if (product.gender) attributes.push({ label: "الفئة", value: product.gender });
  if (product.usageNote) attributes.push({ label: "الاستخدام", value: product.usageNote });

  return (
    <div className="container-page py-8 sm:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <ProductViewTracker
        product={{
          id: product.id,
          slug: product.slug,
          name: product.name,
          price: product.price,
        }}
      />

      {/* Breadcrumbs */}
      <nav
        aria-label="مسار التنقل"
        className="flex flex-wrap items-center gap-1.5 text-sm text-muted"
      >
        <Link href="/" className="transition-colors hover:text-brand-ink">
          الرئيسية
        </Link>
        <ChevronLeft className="size-3.5" aria-hidden />
        <Link href="/products" className="transition-colors hover:text-brand-ink">
          المنتجات
        </Link>
        {product.category ? (
          <>
            <ChevronLeft className="size-3.5" aria-hidden />
            <Link
              href={`/products?category=${product.category.slug}`}
              className="transition-colors hover:text-brand-ink"
            >
              {product.category.name}
            </Link>
          </>
        ) : null}
        <ChevronLeft className="size-3.5" aria-hidden />
        <span className="font-medium text-ink" aria-current="page">
          {product.name}
        </span>
      </nav>

      <ProductColorProvider initialColor={product.colors[0]?.name ?? null}>
        <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-14">
          {/* Gallery */}
          <ProductGallery
            images={product.images}
            videos={product.videos}
            name={product.name}
          />

        {/* Info — on mobile the buy box sits above the description */}
        <div className="flex min-w-0 flex-col">
          {/* Badges + title + price */}
          <div className="order-1">
            <div className="flex flex-wrap items-center gap-2">
              {product.category ? (
                <Badge variant="neutral">{product.category.name}</Badge>
              ) : null}
              {product.hasDiscount ? (
                <Badge variant="success">خصم {product.discountPercent}%</Badge>
              ) : null}
              {product.freeShipping ? (
                <Badge variant="success">شحن مجاني</Badge>
              ) : null}
              {product.inStock ? (
                <Badge variant="success">متوفر</Badge>
              ) : (
                <Badge variant="neutral">نفدت الكمية</Badge>
              )}
            </div>

            <h1 className="mt-4 text-2xl font-bold leading-snug sm:text-3xl">
              {product.name}
            </h1>

            <Price
              price={product.price}
              oldPrice={product.oldPrice}
              size="lg"
              className="mt-5"
            />
          </div>

          {/* Colors + sizes + quantity + add to cart + wishlist */}
          <div className="order-2 lg:order-3">
            <AddToCartPanel product={product} />

            <div className="mt-3">
              <WishlistButton
                productId={product.id}
                slug={product.slug}
                name={product.name}
                image={product.imageUrl}
                price={product.price}
              />
            </div>
          </div>

          {/* Description */}
          {product.description ? (
            <div className="order-3 mt-8 border-t border-line pt-6 lg:order-2 lg:mt-7">
              <h2 className="mb-3 text-sm font-bold text-ink">الوصف</h2>
              <p className="whitespace-pre-line text-sm leading-8 text-muted sm:text-base">
                {product.description}
              </p>
            </div>
          ) : null}

          <div className="order-4">
            {/* Attributes */}
            {attributes.length > 0 ? (
              <div className="mt-9 border-t border-line pt-6">
                <h2 className="mb-4 text-sm font-bold text-ink">
                  تفاصيل المنتج
                </h2>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
                  {attributes.map((attr) => (
                    <div key={attr.label} className="flex gap-2 text-sm">
                      <dt className="shrink-0 text-muted">{attr.label}:</dt>
                      <dd className="font-medium text-ink">{attr.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {/* Delivery note */}
            <div
              className={
                product.freeShipping
                  ? "mt-7 flex items-center gap-2.5 rounded-lg border border-brand-line bg-brand-soft/60 px-4 py-3 text-sm font-semibold text-brand-ink"
                  : "mt-7 flex items-center gap-2.5 rounded-lg border border-line bg-surface px-4 py-3 text-sm text-muted"
              }
            >
              <Truck className="size-4.5 shrink-0 text-brand-ink" aria-hidden />
              {product.freeShipping
                ? "شحن مجاني لهذا المنتج 🎉 — شحن لكل محافظات مصر خلال 2-5 أيام عمل"
                : "شحن لكل محافظات مصر خلال 2-5 أيام عمل — الدفع عند الاستلام"}
            </div>

            {/* Reviews — approved only; submitted ones await moderation */}
            <ProductReviews
              productId={product.id}
              productSlug={product.slug}
              reviews={reviews}
              summary={summary}
            />
          </div>
        </div>
      </div>
      </ProductColorProvider>

      {/* Related */}
      {related.length > 0 ? (
        <section className="mt-16 sm:mt-20">
          <div className="mb-8">
            <p className="section-kicker">اختيارات أخرى</p>
            <h2 className="mt-1.5 text-2xl font-bold">قد يعجبك أيضًا</h2>
          </div>
          <ProductGrid products={related} />
        </section>
      ) : null}
    </div>
  );
}
