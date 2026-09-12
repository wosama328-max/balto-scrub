import type { MetadataRoute } from "next";
import { getActiveProducts } from "@/lib/db/products";
import { getSiteUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${base}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${base}/products`,
      changeFrequency: "daily",
      priority: 0.9,
    },
  ];

  try {
    const products = await getActiveProducts();
    return [
      ...staticRoutes,
      ...products.map((product) => ({
        url: `${base}/products/${product.slug}`,
        lastModified: new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })),
    ];
  } catch {
    // Database unreachable — still serve the static routes.
    return staticRoutes;
  }
}
