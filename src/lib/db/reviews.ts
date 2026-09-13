import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ReviewInfo = {
  id: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: string;
};

export type ReviewSummary = {
  average: number;
  count: number;
};

type ReviewRow = {
  id: string;
  name: string;
  rating: number;
  comment: string;
  created_at: string;
};

/** Approved reviews for a product, newest first. */
export async function getApprovedReviews(
  productId: string
): Promise<ReviewInfo[]> {
  if (!productId) return [];
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("product_reviews")
    .select("id, name, rating, comment, created_at")
    .eq("product_id", productId)
    .eq("is_approved", true)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw new Error(`Failed to load reviews: ${error.message}`);
  return (data ?? []).map((row) => {
    const r = row as ReviewRow;
    return {
      id: String(r.id),
      name: String(r.name),
      rating: Number(r.rating),
      comment: String(r.comment),
      createdAt: String(r.created_at),
    };
  });
}

/** Average rating + approved count for JSON-LD and the product header. */
export async function getReviewSummary(
  productId: string
): Promise<ReviewSummary> {
  try {
    const reviews = await getApprovedReviews(productId);
    if (reviews.length === 0) return { average: 0, count: 0 };
    const average =
      reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
    return {
      average: Math.round(average * 10) / 10,
      count: reviews.length,
    };
  } catch {
    // reviews are an enhancement — never break the product page
    return { average: 0, count: 0 };
  }
}
