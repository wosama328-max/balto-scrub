import type { Metadata } from "next";
import { SITE } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";

export const SITE_LOCALE = "ar_EG";
export const SITE_LANGUAGE = "ar";
export const SITE_COUNTRY = "EG";

export const SITE_KEYWORDS = [
  "Bitora",
  "بيتورا",
  "متجر إلكتروني",
  "تسوق أونلاين",
  "تسوق أونلاين مصر",
  "منتجات مميزة",
  "إلكترونيات",
  "أدوات منزلية",
  "موضة",
  "جمال وعناية",
  "دفع عند الاستلام",
  "شحن لكل مصر",
  "عروض وتخفيضات",
  "أفضل المنتجات",
];

export const DEFAULT_OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: `${SITE.name} — ${SITE.tagline}`,
};

export type OgImage = {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
};

/** Absolute URL for a site path (also encodes Arabic slugs correctly). */
export function absoluteUrl(path = "/"): string {
  const base = getSiteUrl();
  try {
    return new URL(path, `${base}/`).toString();
  } catch {
    return `${base}${path.startsWith("/") ? path : `/${path}`}`;
  }
}

/** Keeps remote URLs untouched and resolves local paths against the site URL. */
export function resolveImageUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return absoluteUrl(url);
}

/** Strips HTML tags/entities and collapses whitespace for meta text. */
export function stripHtml(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds a clean meta description: strips HTML, falls back when empty,
 * and truncates at a word boundary near `maxLength`.
 */
export function metaDescription(
  text: string | null | undefined,
  fallback: string,
  maxLength = 160
): string {
  const clean = stripHtml(text);
  const source = clean.length > 0 ? clean : fallback;
  if (source.length <= maxLength) return source;

  const cut = source.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed =
    lastSpace > Math.floor(maxLength * 0.6) ? cut.slice(0, lastSpace) : cut;
  return `${trimmed.trim()}…`;
}

export function buildOpenGraph({
  title,
  description,
  url = "/",
  images,
  type = "website",
}: {
  title: string;
  description: string;
  url?: string;
  images?: OgImage[];
  type?: "website" | "article";
}): NonNullable<Metadata["openGraph"]> {
  return {
    type,
    locale: SITE_LOCALE,
    siteName: SITE.name,
    url,
    title,
    description,
    images: images && images.length > 0 ? images : [DEFAULT_OG_IMAGE],
  };
}

export function buildTwitter({
  title,
  description,
  images,
}: {
  title: string;
  description: string;
  images?: OgImage[];
}): NonNullable<Metadata["twitter"]> {
  const list = images && images.length > 0 ? images : [DEFAULT_OG_IMAGE];
  return {
    card: "summary_large_image",
    title,
    description,
    images: list.map((image) => image.url),
  };
}

export function buildRobots(): NonNullable<Metadata["robots"]> {
  return {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  };
}

/** Google Search Console / Bing verification tags (env-driven). */
export function buildVerification(): Metadata["verification"] | undefined {
  const google =
    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() ||
    process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing =
    process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim() ||
    process.env.BING_SITE_VERIFICATION?.trim();
  const yandex =
    process.env.NEXT_PUBLIC_YANDEX_SITE_VERIFICATION?.trim() ||
    process.env.YANDEX_SITE_VERIFICATION?.trim();

  if (!google && !bing && !yandex) return undefined;

  const other: Record<string, string> = {};
  if (bing) other["msvalidate.01"] = bing;

  return {
    ...(google ? { google } : {}),
    ...(yandex ? { yandex } : {}),
    ...(Object.keys(other).length > 0 ? { other } : {}),
  };
}
