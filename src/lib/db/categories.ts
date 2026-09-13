import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CategoryInfo, CategoryRow } from "@/lib/db/types";

export type AdminCategoryInfo = CategoryInfo & { isActive: boolean };

function mapCategory(row: CategoryRow): CategoryInfo {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    imageUrl: row.image_url ?? null,
  };
}

/** Active categories, ordered for display. */
export const getCategories = cache(async (): Promise<CategoryInfo[]> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) throw new Error(`Failed to load categories: ${error.message}`);
  return (data ?? []).map((row) => mapCategory(row as CategoryRow));
});

/** All categories incl. inactive (admin). */
export async function getAllCategoriesAdmin(): Promise<AdminCategoryInfo[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) throw new Error(`Failed to load categories: ${error.message}`);
  return (data ?? []).map((row) => {
    const raw = row as CategoryRow;
    return { ...mapCategory(raw), isActive: raw.is_active };
  });
}
