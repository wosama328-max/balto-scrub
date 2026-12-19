import { SectionHeading } from "@/components/home/section-heading";
import { loadBestSellers, loadNewArrivals } from "@/components/home/loaders";
import { ProductGrid } from "@/components/products/product-card";
import type { ProductSummary } from "@/lib/db/types";

/** Shared layout for product collection sections (best sellers, new arrivals). */
export function ProductCollectionSection({
  kicker,
  title,
  description,
  href = "/products",
  linkLabel = "عرض الكل",
  products,
  emptyState,
}: {
  kicker: string;
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
  products: ProductSummary[];
  emptyState?: React.ReactNode;
}) {
  return (
    <section className="container-page py-14 sm:py-16">
      <SectionHeading
        kicker={kicker}
        title={title}
        description={description}
        href={href}
        linkLabel={linkLabel}
      />
      <div className="mt-8">
        {products.length > 0 ? (
          <ProductGrid products={products} eagerCount={2} />
        ) : (
          (emptyState ?? null)
        )}
      </div>
    </section>
  );
}

function StoreSetupNotice() {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
      <p className="font-bold">المتجر قيد التجهيز</p>
      <p className="mt-2 text-sm leading-7 text-muted">
        منتجاتنا قادمة قريبًا — تابعنا.
      </p>
    </div>
  );
}

export async function BestSellersSection() {
  const products = await loadBestSellers();
  return (
    <ProductCollectionSection
      kicker="الأكثر طلبًا"
      title="الأكثر مبيعًا"
      description="منتجات عملاؤنا بيحبّوها وبيشتروها أكتر من غيرها."
      products={products}
      emptyState={<StoreSetupNotice />}
    />
  );
}

export async function NewArrivalsSection() {
  const products = await loadNewArrivals();
  if (products.length === 0) return null;
  return (
    <ProductCollectionSection
      kicker="لسه واصل"
      title="وصل حديثًا"
      description="أحدث المنتجات اللي ضفناها للمتجر — كن أول من يقتنيها."
      products={products}
    />
  );
}
