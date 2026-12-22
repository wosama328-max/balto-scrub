import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Truck } from "lucide-react";
import { ProductGallery } from "@/components/products/product-gallery";
import { AddToCartPanel } from "@/components/products/add-to-cart-panel";
import { BundleRecommendation } from "@/components/products/bundle-recommendation";
import { ProductColorProvider } from "@/components/products/product-color-context";
import { ProductGrid } from "@/components/products/product-card";
import { ProductReviews } from "@/components/products/product-reviews";
import { WishlistButton } from "@/components/products/wishlist-button";
import { ProductViewTracker } from "@/components/analytics/product-view-tracker";
import { Price } from "@/components/ui/price";
import { Badge } from "@/components/ui/badge";
import { JsonLd } from "@/components/seo/json-ld";
import {
  getProductBySlug,
  getProductsByIds,
  getRelatedProducts,
} from "@/lib/db/products";
import { getApprovedReviews, getReviewSummary } from "@/lib/db/reviews";
import { SITE } from "@/lib/constants";
import { productPageSchema } from "@/lib/structured-data";
import {
  buildOpenGraph,
  buildRobots,
  buildTwitter,
  metaDescription,
  resolveImageUrl,
  type OgImage,
} from "@/lib/seo";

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
    return {
      title: "المنتج غير موجود",
      robots: { index: false, follow: false },
    };
  }

  const description = metaDescription(
    product.description,
    `اشترِ ${product.name} من ${SITE.name} — دفع عند الاستلام وشحن لكل محافظات مصر.`
  );

  const imageUrls = (
    product.images.length > 0
      ? product.images.map((image) => image.url)
      : product.imageUrl
        ? [product.imageUrl]
        : []
  ).filter((url) => url.length > 0);

  const images: OgImage[] = imageUrls.slice(0, 1).map((url) => ({
    url: resolveImageUrl(url),
    alt: product.name,
  }));

  const keywords = [
    product.name,
    product.category?.name,
    ...product.colors.map((color) => color.name),
    ...product.sizes.map((size) => size.size),
    SITE.name,
    "دفع عند الاستلام",
    "شحن لكل مصر",
  ].filter((keyword): keyword is string => Boolean(keyword && keyword.trim()));

  const canonical = `/products/${product.slug}`;

  return {
    title: product.name,
    description,
    keywords,
    alternates: { canonical },
    robots: buildRobots(),
    openGraph: buildOpenGraph({
      title: product.name,
      description,
      url: canonical,
      images,
    }),
    twitter: buildTwitter({
      title: product.name,
      description,
      images,
    }),
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug: rawSlug } = await params;
  const slug = decodeSlug(rawSlug);
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  const [related, bundlePartners, reviews, summary] = await Promise.all([
    getRelatedProducts(product.id, product.category?.id ?? null, 4),
    product.bundleProductId && product.bundlePrice !== null
      ? getProductsByIds([product.bundleProductId])
      : Promise.resolve([]),
    getApprovedReviews(product.id),
    getReviewSummary(product.id),
  ]);
  const bundlePartner =
    bundlePartners.find(
      (partner) =>
        partner.id !== product.id &&
        partner.inStock &&
        product.bundlePrice !== null
    ) ?? null;
  const productJsonLd = productPageSchema(product, reviews, summary);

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
      <JsonLd data={productJsonLd} />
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

      <ProductColorProvider
        initialColor={product.colors[0]?.name ?? null}
        initialSize={
          product.sizes.length === 1 ? (product.sizes[0]?.size ?? null) : null
        }
      >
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
          <div id="product-buy-box" className="order-2 scroll-mt-24 lg:order-3">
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

          {/* Complementary product bundle — directly under the description */}
          {bundlePartner && product.bundlePrice !== null ? (
            <div className="order-3 lg:order-2">
              <BundleRecommendation
                product={product}
                partner={bundlePartner}
                bundlePrice={product.bundlePrice}
              />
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
