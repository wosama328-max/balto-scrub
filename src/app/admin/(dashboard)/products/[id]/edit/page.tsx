import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import {
  getProductByIdAdmin,
  getProductOptionsAdmin,
} from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { getStoreSettings } from "@/lib/db/settings";
import { ProductForm } from "@/components/admin/product-form";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; warning?: string }>;
};

export default async function AdminEditProductPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) notFound();

  const { saved, warning } = await searchParams;
  const [product, categories, settings, productOptions] = await Promise.all([
    getProductByIdAdmin(id),
    getCategories(),
    getStoreSettings(),
    getProductOptionsAdmin(),
  ]);
  if (!product) notFound();

  return (
    <div className="space-y-6">
      <header>
        <Link
          href="/admin/products"
          className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-brand-ink"
        >
          <ArrowRight className="size-4" aria-hidden />
          العودة للمنتجات
        </Link>
        <h1 className="mt-3 text-2xl font-bold">تعديل: {product.name}</h1>
        <p className="mt-1 font-mono text-xs text-muted" dir="ltr">
          /products/{product.slug}
        </p>
      </header>

      <ProductForm
        mode="edit"
        product={product}
        categories={categories}
        platforms={settings.productPlatforms}
        bundleProductOptions={productOptions.filter(
          (option) => option.id !== product.id
        )}
        saved={saved === "1"}
        warning={warning === "1"}
      />
    </div>
  );
}
