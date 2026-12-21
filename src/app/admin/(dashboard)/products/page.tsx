import Image from "next/image";
import Link from "next/link";
import { Package, Pencil, Plus, Star, TriangleAlert } from "lucide-react";
import { getAllProductsAdmin } from "@/lib/db/products";
import { getStoreSettings } from "@/lib/db/settings";
import { ProductRowActions } from "@/components/admin/product-row-actions";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatNumber, formatPrice } from "@/lib/format";
import { LOW_STOCK_THRESHOLD } from "@/lib/constants";
import { calcProfit } from "@/lib/profit";
import { PlatformBadge } from "@/components/admin/platform-badge";

export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const [products, settings] = await Promise.all([
    getAllProductsAdmin(),
    getStoreSettings(),
  ]);
  const platforms = settings.productPlatforms;
  const lowStockProducts = products.filter(
    (p) => p.totalStock > 0 && p.totalStock <= LOW_STOCK_THRESHOLD
  );
  const outOfStockCount = products.filter((p) => p.totalStock === 0).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">المنتجات</h1>
          <p className="mt-1 text-sm text-muted">
            {formatNumber(products.length)} منتجًا في المتجر
          </p>
        </div>
        <Link
          href="/admin/products/new"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          <Plus className="size-4.5" aria-hidden />
          إضافة منتج
        </Link>
      </header>

      {(lowStockProducts.length > 0 || outOfStockCount > 0) ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 text-sm text-warning">
          <TriangleAlert className="size-4.5 shrink-0" aria-hidden />
          <p className="font-medium leading-6">
            {lowStockProducts.length > 0
              ? `${formatNumber(lowStockProducts.length)} منتجًا مخزونه منخفض (${LOW_STOCK_THRESHOLD} قطع أو أقل)`
              : ""}
            {lowStockProducts.length > 0 && outOfStockCount > 0 ? " — " : ""}
            {outOfStockCount > 0
              ? `${formatNumber(outOfStockCount)} منتجًا نفد مخزونه تمامًا`
              : ""}
            — راجع أرقام المخزون من صفحة تعديل كل منتج.
          </p>
        </div>
      ) : null}

      {products.length === 0 ? (
        <EmptyState
          icon={Package}
          title="لا توجد منتجات بعد"
          description="أضف أول منتج إلى متجر Bitora وابدأ البيع."
          action={
            <Link
              href="/admin/products/new"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              <Plus className="size-4.5" aria-hidden />
              إضافة منتج
            </Link>
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="card-surface hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead className="border-b border-line bg-surface/60">
                <tr>
                  <th className="table-th">المنتج</th>
                  <th className="table-th">المنصة</th>
                  <th className="table-th">السعر</th>
                  <th className="table-th">التكلفة</th>
                  <th className="table-th">الربح</th>
                  <th className="table-th">المخزون</th>
                  <th className="table-th">الحالة</th>
                  <th className="table-th text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {products.map((product, index) => {
                  const lowStock =
                    product.totalStock > 0 &&
                    product.totalStock <= LOW_STOCK_THRESHOLD;
                  const profit = product.sourcing
                    ? calcProfit(product.price, product.sourcing.costPrice)
                    : null;
                  return (
                    <tr
                      key={product.id}
                      className="transition-colors hover:bg-surface/60"
                    >
                      <td className="table-td">
                        <div className="flex items-center gap-3">
                          <div className="relative aspect-[4/5] w-10 shrink-0 overflow-hidden rounded-md border border-line bg-surface">
                            {product.imageUrl ? (
                              <Image
                                src={product.imageUrl}
                                alt={product.name}
                                fill
                                sizes="40px"
                                className="object-cover"
                              />
                            ) : (
                              <Image
                                src="/bitora-mark-v2.png"
                                alt={product.name}
                                width={32}
                                height={32}
                                className="absolute inset-0 m-auto rounded object-contain opacity-80"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-medium text-ink">
                              <span className="max-w-48 truncate">
                                {product.name}
                              </span>
                              {product.featured ? (
                                <Star
                                  className="size-3.5 shrink-0 fill-brand text-brand"
                                  aria-label="منتج مميز"
                                />
                              ) : null}
                            </p>
                            <p
                              className="mt-0.5 truncate font-mono text-[11px] text-muted"
                              dir="ltr"
                            >
                              /{product.slug}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="table-td">
                        <PlatformBadge
                          platform={product.sourcing?.platform}
                          platforms={platforms}
                        />
                        {product.category ? (
                          <p className="mt-1 text-[11px] text-muted">
                            {product.category.name}
                          </p>
                        ) : null}
                      </td>
                      <td className="table-td font-bold tabular-nums text-brand-ink">
                        {formatPrice(product.price)}
                        {product.freeShipping ? (
                          <span className="mt-0.5 block text-[11px] font-semibold text-brand-ink">
                            شحن مجاني
                          </span>
                        ) : null}
                      </td>
                      <td className="table-td tabular-nums text-muted">
                        {product.sourcing
                          ? formatPrice(product.sourcing.costPrice)
                          : "—"}
                      </td>
                      <td className="table-td tabular-nums">
                        {profit ? (
                          <span
                            className={
                              profit.profit < 0
                                ? "font-bold text-danger"
                                : "font-bold text-success"
                            }
                          >
                            {formatPrice(profit.profit)}
                            <span className="mt-0.5 block text-[11px] font-medium text-muted">
                              {profit.marginPercent}%
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="table-td">
                        <span
                          className={
                            product.totalStock === 0
                              ? "text-danger"
                              : lowStock
                                ? "text-warning"
                                : "text-ink"
                          }
                        >
                          {formatNumber(product.totalStock)} قطعة
                        </span>
                        {lowStock ? (
                          <Badge variant="warning" className="ms-2">
                            مخزون منخفض
                          </Badge>
                        ) : null}
                        {product.totalStock === 0 ? (
                          <Badge variant="danger" className="ms-2">
                            نفد
                          </Badge>
                        ) : null}
                      </td>
                      <td className="table-td">
                        {product.isActive ? (
                          <Badge variant="success">نشط</Badge>
                        ) : (
                          <Badge variant="neutral">غير نشط</Badge>
                        )}
                      </td>
                      <td className="table-td">
                        <ProductRowActions
                          product={product}
                          position={{ index, total: products.length }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {products.map((product, index) => (
              <li key={product.id} className="card-surface p-4">
                <div className="flex items-start gap-3">
                  <div className="relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                    {product.imageUrl ? (
                      <Image
                        src={product.imageUrl}
                        alt={product.name}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    ) : (
                      <Image
                        src="/bitora-mark-v2.png"
                        alt={product.name}
                        width={44}
                        height={44}
                        className="absolute inset-0 m-auto rounded object-contain opacity-80"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-semibold text-ink">
                      <span className="line-clamp-1">{product.name}</span>
                      {product.featured ? (
                        <Star
                          className="size-3.5 shrink-0 fill-brand text-brand"
                          aria-label="منتج مميز"
                        />
                      ) : null}
                    </p>
                    <p className="mt-1 text-sm font-bold text-brand-ink">
                      {formatPrice(product.price)}
                    </p>
                    {product.sourcing ? (
                      <p className="mt-1 text-xs text-muted">
                        التكلفة: {formatPrice(product.sourcing.costPrice)} · الربح:{" "}
                        <span
                          className={
                            calcProfit(product.price, product.sourcing.costPrice)
                              .profit < 0
                              ? "font-bold text-danger"
                              : "font-bold text-success"
                          }
                        >
                          {
                            calcProfit(product.price, product.sourcing.costPrice)
                              .profit
                          }{" "}
                          ج.م
                        </span>
                      </p>
                    ) : null}
                    <p
                      className={`mt-1 text-xs ${
                        product.totalStock === 0 ? "text-danger" : "text-muted"
                      }`}
                    >
                      المخزون: {formatNumber(product.totalStock)} قطعة
                      {product.category ? ` · ${product.category.name}` : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <PlatformBadge
                        platform={product.sourcing?.platform}
                        platforms={platforms}
                      />
                      {product.isActive ? (
                        <Badge variant="success">نشط</Badge>
                      ) : (
                        <Badge variant="neutral">غير نشط</Badge>
                      )}
                      {product.freeShipping ? (
                        <Badge variant="success">شحن مجاني</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-line/70 pt-3">
                  <ProductRowActions
                    product={product}
                    full
                    position={{ index, total: products.length }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Pencil className="size-3.5" aria-hidden />
        الترتيب هنا هو ترتيب ظهور المنتجات في المتجر — استخدم الأسهم لترتيب
        العرض. لتعديل الصور والألوان والمقاسات، افتح صفحة تعديل المنتج.
      </p>
    </div>
  );
}
