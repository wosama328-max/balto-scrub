import { SITE } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";
import { FAQ_ITEMS } from "@/lib/faq";
import { absoluteUrl, metaDescription } from "@/lib/seo";
import type { ProductDetails, ProductSummary } from "@/lib/db/types";
import type { ReviewInfo, ReviewSummary } from "@/lib/db/reviews";

type JsonLdNode = Record<string, unknown>;

export function graph(...nodes: JsonLdNode[]): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@graph": nodes,
  };
}

export function organizationSchema(options?: {
  email?: string | null;
  phone?: string | null;
  sameAs?: (string | null | undefined)[];
}): JsonLdNode {
  const base = getSiteUrl();
  const sameAs = (options?.sameAs ?? []).filter(
    (url): url is string => typeof url === "string" && url.trim().length > 0
  );
  const email = options?.email?.trim() || SITE.contactEmail;
  const phone = options?.phone?.trim();

  return {
    "@type": ["Organization", "OnlineStore"],
    "@id": `${base}/#organization`,
    name: SITE.name,
    alternateName: SITE.nameLatin,
    url: `${base}/`,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/bitora-mark-v2.png"),
      width: 512,
      height: 512,
    },
    image: absoluteUrl("/og-image.png"),
    description: SITE.description,
    slogan: SITE.tagline,
    email,
    ...(phone ? { telephone: phone } : {}),
    address: {
      "@type": "PostalAddress",
      addressCountry: "EG",
    },
    areaServed: {
      "@type": "Country",
      name: "Egypt",
    },
    currenciesAccepted: "EGP",
    paymentAccepted: "Cash on Delivery",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      email,
      ...(phone ? { telephone: phone } : {}),
      availableLanguage: ["ar", "Arabic"],
      areaServed: "EG",
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function websiteSchema(): JsonLdNode {
  const base = getSiteUrl();
  return {
    "@type": "WebSite",
    "@id": `${base}/#website`,
    url: `${base}/`,
    name: SITE.name,
    alternateName: SITE.nameLatin,
    description: SITE.description,
    inLanguage: "ar-EG",
    publisher: { "@id": `${base}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${base}/products?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function homePageSchema(options?: {
  email?: string | null;
  phone?: string | null;
  sameAs?: (string | null | undefined)[];
  includeFaq?: boolean;
}): JsonLdNode {
  const base = getSiteUrl();
  const nodes: JsonLdNode[] = [
    organizationSchema(options),
    websiteSchema(),
    {
      "@type": "WebPage",
      "@id": `${base}/#webpage`,
      url: `${base}/`,
      name: `${SITE.name} | ${SITE.tagline}`,
      description: SITE.description,
      inLanguage: "ar-EG",
      isPartOf: { "@id": `${base}/#website` },
      about: { "@id": `${base}/#organization` },
    },
  ];

  if (options?.includeFaq) {
    nodes.push(faqSchema());
  }

  return graph(...nodes);
}

export function faqSchema(): JsonLdNode {
  return {
    "@type": "FAQPage",
    "@id": `${getSiteUrl()}/#faq`,
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function breadcrumbSchema(
  items: { name: string; path: string }[]
): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function productPageSchema(
  product: ProductDetails,
  reviews: ReviewInfo[],
  summary: ReviewSummary
): JsonLdNode {
  const base = getSiteUrl();
  const url = absoluteUrl(`/products/${product.slug}`);
  const images = product.images
    .map((image) => image.url)
    .filter((image) => image.length > 0);
  if (images.length === 0 && product.imageUrl) images.push(product.imageUrl);

  const fallbackDescription = `اشترِ ${product.name} من ${SITE.name} — دفع عند الاستلام وشحن لكل محافظات مصر.`;
  const description = metaDescription(
    product.description,
    fallbackDescription,
    300
  );

  const reviewNodes = reviews.slice(0, 5).map((review) => ({
    "@type": "Review",
    author: { "@type": "Person", name: review.name },
    datePublished: review.createdAt.slice(0, 10),
    reviewBody: review.comment,
    reviewRating: {
      "@type": "Rating",
      ratingValue: review.rating,
      bestRating: 5,
      worstRating: 1,
    },
  }));

  const productNode: JsonLdNode = {
    "@type": "Product",
    "@id": `${url}#product`,
    name: product.name,
    url,
    description,
    ...(images.length > 0 ? { image: images } : {}),
    sku: product.id,
    ...(product.category ? { category: product.category.name } : {}),
    brand: { "@type": "Brand", name: SITE.name },
    ...(product.material ? { material: product.material } : {}),
    ...(product.colors.length > 0
      ? { color: product.colors.map((color) => color.name).join(", ") }
      : {}),
    ...(summary.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: summary.average,
            reviewCount: summary.count,
            bestRating: 5,
            worstRating: 1,
          },
          ...(reviewNodes.length > 0 ? { review: reviewNodes } : {}),
        }
      : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "EGP",
      price: product.price,
      availability: product.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@type": "Organization",
        name: SITE.name,
        url: base,
      },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "EG",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 0,
            maxValue: 1,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 2,
            maxValue: 5,
            unitCode: "DAY",
          },
        },
        ...(product.freeShipping
          ? {
              shippingRate: {
                "@type": "MonetaryAmount",
                value: 0,
                currency: "EGP",
              },
            }
          : {}),
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "EG",
        returnPolicyCategory:
          "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 14,
      },
    },
  };

  const breadcrumbItems: { name: string; path: string }[] = [
    { name: "الرئيسية", path: "/" },
    { name: "المنتجات", path: "/products" },
  ];
  if (product.category) {
    breadcrumbItems.push({
      name: product.category.name,
      path: `/products?category=${encodeURIComponent(product.category.slug)}`,
    });
  }
  breadcrumbItems.push({
    name: product.name,
    path: `/products/${product.slug}`,
  });

  return graph(productNode, breadcrumbSchema(breadcrumbItems));
}

export function productsPageSchema(products: ProductSummary[]): JsonLdNode {
  const url = absoluteUrl("/products");
  const name = "المنتجات";
  const description = `تصفح تشكيلة ${SITE.name} من الإلكترونيات والمنزل والموضة والجمال والمزيد.`;

  return graph(
    {
      "@type": "CollectionPage",
      "@id": `${url}#webpage`,
      url,
      name: `${name} | ${SITE.name}`,
      description,
      inLanguage: "ar-EG",
    },
    {
      "@type": "ItemList",
      "@id": `${url}#products`,
      name: `منتجات ${SITE.name}`,
      numberOfItems: products.length,
      itemListElement: products.slice(0, 100).map((product, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: absoluteUrl(`/products/${product.slug}`),
        name: product.name,
      })),
    },
    breadcrumbSchema([
      { name: "الرئيسية", path: "/" },
      { name: "المنتجات", path: "/products" },
    ])
  );
}
