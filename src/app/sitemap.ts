import type { MetadataRoute } from "next";
import { getActiveProducts } from "@/lib/db/products";
import { getSiteUrl } from "@/lib/env";
import { absoluteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: getSiteUrl(),
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: absoluteUrl("/products"),
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
  ];

  try {
    const products = await getActiveProducts();
    return [
      ...staticRoutes,
      ...products.map((product) => ({
        url: absoluteUrl(`/products/${product.slug}`),
        lastModified: product.createdAt ? new Date(product.createdAt) : now,
        changeFrequency: "weekly" as const,
        priority: 0.8,
        ...(product.imageUrl ? { images: [product.imageUrl] } : {}),
      })),
    ];
  } catch {
    // Database unreachable — still serve the static routes.
    return staticRoutes;
  }
}
