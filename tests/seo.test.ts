import { afterEach, describe, expect, it, vi } from "vitest";
import {
  absoluteUrl,
  buildVerification,
  metaDescription,
  resolveImageUrl,
  stripHtml,
} from "@/lib/seo";
import { homePageSchema, organizationSchema, websiteSchema } from "@/lib/structured-data";

describe("seo helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("normalizes NEXT_PUBLIC_SITE_URL without protocol or trailing slash", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "bitora.com///");
    expect(absoluteUrl("/products")).toBe("https://bitora.com/products");
    expect(absoluteUrl("/")).toBe("https://bitora.com/");
  });

  it("encodes Arabic product slugs in absolute URLs", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://bitora.com");
    expect(absoluteUrl("/products/ساعة")).toBe(
      "https://bitora.com/products/%D8%B3%D8%A7%D8%B9%D8%A9"
    );
  });

  it("keeps remote image URLs and resolves local paths", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://bitora.com");
    expect(resolveImageUrl("https://cdn.example.com/a.webp")).toBe(
      "https://cdn.example.com/a.webp"
    );
    expect(resolveImageUrl("/og-image.png")).toBe(
      "https://bitora.com/og-image.png"
    );
  });

  it("strips HTML and truncates meta descriptions on a word boundary", () => {
    expect(stripHtml("<p>منتج <b>مميز</b>&nbsp;جدًا</p>")).toBe(
      "منتج مميز جدًا"
    );
    const long = "كلمة ".repeat(80);
    const result = metaDescription(long, "fallback", 50);
    expect(result.length).toBeLessThanOrEqual(50);
    expect(result.endsWith("…")).toBe(true);
    expect(metaDescription(null, "الوصف الافتراضي")).toBe("الوصف الافتراضي");
  });

  it("builds verification tags only when env vars are set", () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION", "");
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", "");
    vi.stubEnv("NEXT_PUBLIC_BING_SITE_VERIFICATION", "");
    vi.stubEnv("BING_SITE_VERIFICATION", "");
    vi.stubEnv("NEXT_PUBLIC_YANDEX_SITE_VERIFICATION", "");
    vi.stubEnv("YANDEX_SITE_VERIFICATION", "");
    expect(buildVerification()).toBeUndefined();

    vi.stubEnv("NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION", "google-token");
    vi.stubEnv("NEXT_PUBLIC_BING_SITE_VERIFICATION", "bing-token");
    expect(buildVerification()).toEqual({
      google: "google-token",
      other: { "msvalidate.01": "bing-token" },
    });
  });

  it("builds Organization/WebSite structured data for the live domain", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://bitora.com");
    const org = organizationSchema({
      email: "info@bitora.com",
      sameAs: ["https://facebook.com/bitora", null],
    });
    expect(org["@id"]).toBe("https://bitora.com/#organization");
    expect(org.logo).toMatchObject({
      url: "https://bitora.com/bitora-mark-v2.png",
    });
    expect(org.sameAs).toEqual(["https://facebook.com/bitora"]);

    const site = websiteSchema();
    expect(site["@id"]).toBe("https://bitora.com/#website");
    expect(site.inLanguage).toBe("ar-EG");

    const home = homePageSchema({ includeFaq: true });
    const types = (home["@graph"] as { "@type": string }[]).map((n) => n["@type"]);
    expect(types).toContain("FAQPage");
    expect(types).toContain("WebPage");
  });
});
