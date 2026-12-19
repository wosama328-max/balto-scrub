import { loadCatalog, loadCategories } from "@/components/home/loaders";
import {
  CategoryShowcaseTabs,
  type CategoryShowcaseGroup,
} from "@/components/home/category-showcase-tabs";

const MAX_PRODUCTS_PER_CATEGORY = 10;

/** Server wrapper: groups the catalog by category for the tabbed showcase. */
export async function CategoryShowcaseSection() {
  const [categories, catalog] = await Promise.all([
    loadCategories(),
    loadCatalog(),
  ]);

  const baseCategories =
    categories.length > 0
      ? categories.map((c) => ({ name: c.name, slug: c.slug }))
      : Array.from(
          new Map(
            catalog
              .filter((product) => product.category)
              .map((product) => [
                product.category!.slug,
                {
                  name: product.category!.name,
                  slug: product.category!.slug,
                },
              ])
          ).values()
        );

  const groups: CategoryShowcaseGroup[] = baseCategories
    .map((category) => ({
      slug: category.slug,
      name: category.name,
      products: catalog
        .filter((product) => product.category?.slug === category.slug)
        .slice(0, MAX_PRODUCTS_PER_CATEGORY),
    }))
    .filter((group) => group.products.length > 0);

  if (groups.length === 0) return null;

  return <CategoryShowcaseTabs groups={groups} />;
}
