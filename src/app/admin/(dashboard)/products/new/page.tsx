import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductForm } from "@/components/admin/product-form";
import { getCategories } from "@/lib/db/categories";
import { getProductOptionsAdmin } from "@/lib/db/products";
import { getStoreSettings } from "@/lib/db/settings";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  const [categories, settings, productOptions] = await Promise.all([
    getCategories(),
    getStoreSettings(),
    getProductOptionsAdmin(),
  ]);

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
        <h1 className="mt-3 text-2xl font-bold">إضافة منتج جديد</h1>
        <p className="mt-1 text-sm text-muted">
          أنشئ منتجًا جديدًا في متجر Bitora
        </p>
      </header>

      <ProductForm
        mode="create"
        categories={categories}
        platforms={settings.productPlatforms}
        bundleProductOptions={productOptions}
      />
    </div>
  );
}
