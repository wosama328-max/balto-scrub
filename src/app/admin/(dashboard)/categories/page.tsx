import { getAllCategoriesAdmin } from "@/lib/db/categories";
import { getAllProductsAdmin } from "@/lib/db/products";
import { CategoriesManager } from "@/components/admin/categories-manager";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const [categories, products] = await Promise.all([
    getAllCategoriesAdmin(),
    getAllProductsAdmin(),
  ]);

  // Product counts per category (small catalogs — count in memory).
  const counts: Record<string, number> = {};
  for (const product of products) {
    if (product.category) {
      counts[product.category.id] = (counts[product.category.id] ?? 0) + 1;
    }
  }

  const rows = categories.map((c) => ({
    ...c,
    productCount: counts[c.id] ?? 0,
  }));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">التصنيفات</h1>
        <p className="mt-1 text-sm text-muted">
          أضف وعدّل التصنيفات، ورتّب ظهورها في المتجر والصفحة الرئيسية
        </p>
      </header>

      <CategoriesManager categories={rows} />
    </div>
  );
}
