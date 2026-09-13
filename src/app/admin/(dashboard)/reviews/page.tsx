import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ReviewsManager, type AdminReviewRow } from "@/components/admin/reviews-manager";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  rating: number;
  comment: string;
  is_approved: boolean;
  created_at: string;
  name: string;
  products: { name: string; slug: string } | null;
};

export default async function AdminReviewsPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("product_reviews")
    .select("id, name, rating, comment, is_approved, created_at, products(name, slug)")
    .order("is_approved", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(200);

  const reviews: AdminReviewRow[] = ((data ?? []) as unknown as Row[]).map((row) => {
    const productRaw = row.products as unknown;
    const product = Array.isArray(productRaw) ? productRaw[0] : productRaw;
    return {
      id: String(row.id),
      productName: product?.name ?? "منتج محذوف",
      productSlug: product?.slug ?? "products",
      name: String(row.name),
      rating: Number(row.rating),
      comment: String(row.comment),
      isApproved: Boolean(row.is_approved),
      createdAt: String(row.created_at),
    };
  });

  const pending = reviews.filter((r) => !r.isApproved).length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">تقييمات المنتجات</h1>
        <p className="mt-1 text-sm text-muted">
          {pending > 0
            ? `${pending} مراجعة بانتظار الموافقة — الموافق عليها فقط تظهر في المتجر`
            : "الموافق عليها فقط تظهر في صفحات المنتجات"}
        </p>
      </header>

      <ReviewsManager reviews={reviews} />
    </div>
  );
}
