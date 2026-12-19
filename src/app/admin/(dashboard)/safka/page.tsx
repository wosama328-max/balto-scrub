import Link from "next/link";
import { AlertTriangle, CheckCircle2, ListChecks } from "lucide-react";
import { getCategories } from "@/lib/db/categories";
import { getAllProductsAdmin } from "@/lib/db/products";
import {
  getSafkaIntegrationAdmin,
  getSafkaProductLinksAdmin,
} from "@/lib/db/safka";
import { listSafkaProducts } from "@/lib/safka/client";
import { toSafkaProductListItems } from "@/lib/safka/product-list";
import {
  buildSafkaConnectUrl,
  buildSafkaWebhookUrls,
} from "@/lib/safka/status";
import { getSiteUrl } from "@/lib/env";
import { SITE } from "@/lib/constants";
import { SafkaConnection } from "@/components/admin/safka-connection";
import { SafkaProductBrowser } from "@/components/admin/safka-product-browser";
import { SafkaPriceList } from "@/components/admin/safka-price-list";
import {
  SafkaImportedProducts,
  type SafkaImportedRow,
} from "@/components/admin/safka-imported-products";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ connected?: string }>;
};

const PRODUCTS_PAGE_SIZE = 12;

export default async function AdminSafkaPage({ searchParams }: PageProps) {
  const params = await searchParams;

  const [integrationResult, categories, products] = await Promise.all([
    getSafkaIntegrationAdmin(),
    getCategories().catch(() => []),
    getAllProductsAdmin().catch(() => []),
  ]);

  if (!integrationResult.ok) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl font-bold">ربط صفقة (Safka)</h1>
          <p className="mt-1 text-sm text-muted">
            تكامل الكتالوج والطلبات مع Safka Public API
          </p>
        </header>

        <div className="flex items-start gap-3 rounded-xl border border-danger/25 bg-danger/5 px-4 py-4 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">جداول تكامل صفقة غير جاهزة</p>
            <p className="mt-1 leading-7 text-danger/90">
              شغّل ملف{" "}
              <code dir="ltr" className="font-mono text-xs">
                sql/14_safka_integration.sql
              </code>{" "}
              في Supabase SQL Editor (أو{" "}
              <code dir="ltr" className="font-mono text-xs">
                supabase db push
              </code>
              ) لإنشاء جداول{" "}
              <code dir="ltr" className="font-mono text-xs">
                safka_integration
              </code>{" "}
              و{" "}
              <code dir="ltr" className="font-mono text-xs">
                safka_product_links
              </code>{" "}
              و{" "}
              <code dir="ltr" className="font-mono text-xs">
                safka_order_events
              </code>{" "}
              ودوال الويبهوك، ثم أعد تحميل الصفحة.
            </p>
            <p
              dir="ltr"
              className="mt-2 break-all font-mono text-[11px] opacity-70"
            >
              {integrationResult.error}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const integration = integrationResult.integration;
  const links = await getSafkaProductLinksAdmin().catch(() => []);
  const siteUrl = getSiteUrl();
  const urls = buildSafkaWebhookUrls(siteUrl, integration.webhook_secret);
  const connectUrl = buildSafkaConnectUrl({
    appName: SITE.nameLatin.toLowerCase() || "bitora",
    siteUrl,
    secret: integration.webhook_secret,
  });

  const productById = new Map(products.map((product) => [product.id, product]));
  const importedRows: SafkaImportedRow[] = links
    .map((link): SafkaImportedRow | null => {
      const product = productById.get(link.product_id);
      if (!product) return null;
      return {
        productId: product.id,
        safkaProductId: link.safka_product_id,
        name: product.name,
        slug: product.slug,
        price: product.price,
        isActive: product.isActive,
        barcode: link.barcode,
        syncedAt: link.synced_at,
        variantCount: Array.isArray(link.properties)
          ? link.properties.length
          : 0,
      };
    })
    .filter((row): row is SafkaImportedRow => row !== null);

  const importedBySafkaId: Record<string, { productId: string; slug: string }> =
    Object.fromEntries(
      importedRows.map((row) => [
        row.safkaProductId,
        { productId: row.productId, slug: row.slug },
      ])
    );

  let initial: {
    items: ReturnType<typeof toSafkaProductListItems>;
    totalItems: number;
    pages: number;
    currentPage: number;
  } | null = null;
  let initialError: string | null = null;
  if (!integration.api_key) {
    initialError = "أضف مفتاح API الخاص بصفقة أولًا لعرض منتجات حسابك.";
  } else {
    try {
      const res = await listSafkaProducts(integration.api_key, {
        page: 1,
        size: PRODUCTS_PAGE_SIZE,
      });
      initial = {
        items: toSafkaProductListItems(res.data),
        totalItems: res.totalItems,
        pages: res.pages,
        currentPage: res.currentPage,
      };
    } catch (err) {
      initialError =
        err instanceof Error
          ? err.message
          : "تعذر تحميل منتجات صفقة — تحقق من مفتاح API";
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">ربط صفقة (Safka)</h1>
        <p className="mt-1 text-sm leading-7 text-muted">
          تكامل كامل مع Safka Public API: استيراد المنتجات وتحديثها تلقائيًا،
          مزامنة قائمة أسعار الشحن، واستقبال تحديثات حالة الطلبات —{" "}
          <strong className="text-ink">بدون إنشاء الطلبات تلقائيًا</strong>؛
          الطلبات بتدخلها يدويًا على موقع صفقة وتربطها برقم الطلب.
        </p>
      </header>

      {params.connected === "1" ? (
        <div className="flex items-start gap-3 rounded-xl border border-success/25 bg-success/5 px-4 py-3.5 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">تم الربط مع صفقة</p>
            <p className="mt-1 text-xs leading-6 text-success/90">
              لو المفتاح لسه مش ظاهر تحت، انتظر ثواني وحدّث الصفحة — صفقة بترسل
              المفتاح عبر callbackAPI ثم ترجعك لهنا.
            </p>
          </div>
        </div>
      ) : null}

      <SafkaConnection
        hasKey={Boolean(integration.api_key)}
        apiKeyTail={
          integration.api_key
            ? integration.api_key.slice(-4)
            : null
        }
        keyName={integration.key_name}
        connectedAt={integration.connected_at}
        lastVerifiedAt={integration.last_verified_at}
        webhookSecret={integration.webhook_secret}
        urls={urls}
        connectUrl={connectUrl}
      />

      <SafkaProductBrowser
        categories={categories.map((category) => ({
          id: category.id,
          name: category.name,
        }))}
        initial={initial}
        initialError={initialError}
        importedBySafkaId={importedBySafkaId}
      />

      <SafkaPriceList
        priceList={integration.price_list}
        syncedAt={integration.price_list_synced_at}
      />

      <SafkaImportedProducts rows={importedRows} />

      <section className="card-surface p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
            <ListChecks className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="font-bold">خطوات الطلب اليدوي على صفقة</h2>
            <ol className="mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-muted">
              <li>
                لما يوصلك طلب جديد هنا في{" "}
                <Link
                  href="/admin/orders"
                  className="font-semibold text-brand-ink hover:underline"
                >
                  صفحة الطلبات
                </Link>
                ، افتح تفاصيل الطلب وانسخ بيانات العميل والمنتج.
              </li>
              <li>
                ادخل الطلب يدويًا على موقع صفقة (المنتجات المستوردة هنا بتظهر
                بأكواد صفقة وخصائصها في صفحة المنتج وتفاصيل الطلب).
              </li>
              <li>
                ارجع لتفاصيل الطلب هنا، وحط رقم طلب صفقة (
                <span className="font-mono text-xs" dir="ltr">
                  sk-...
                </span>
                ) في خانة «ربط صفقة».
              </li>
              <li>
                من بعدها أي تغيير في حالة الطلب أو سبب إلغاء/استرجاع على صفقة
                بيوصل تلقائيًا عبر <span dir="ltr">orderHook</span> ويظهر للعميل
                في صفحة تتبع الطلب.
              </li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
