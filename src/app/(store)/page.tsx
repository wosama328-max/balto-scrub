import { Fragment, Suspense, type ReactElement } from "react";
import { Hero } from "@/components/home/hero";
import { CategoriesSection } from "@/components/home/categories-section";
import { DealsSection } from "@/components/home/deals-section";
import {
  BestSellersSection,
  NewArrivalsSection,
} from "@/components/home/product-sections";
import { CategoryShowcaseSection } from "@/components/home/category-showcase-section";
import { WhySection } from "@/components/home/why-section";
import { FaqSection } from "@/components/home/faq-section";
import { CtaSection, CtaSectionView } from "@/components/home/cta-section";
import {
  CategoriesSectionSkeleton,
  DealsSectionSkeleton,
  ProductCollectionSkeleton,
  ShowcaseSectionSkeleton,
} from "@/components/home/skeletons";
import { getStoreSettings } from "@/lib/db/settings";
import type { HomeSectionId, StoreSettings } from "@/lib/settings-shared";
import { SITE } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * The banner sits on white, so the section right below it takes the surface
 * tone (the light "dark white" used across the store) and the page then reads
 * as section-after-section. Applied to whichever section renders first, so it
 * still works when a section above it is empty and renders nothing.
 */
const HOME_FLOW_CLASS =
  "[&>section:first-child]:border-y [&>section:first-child]:border-line [&>section:first-child]:bg-surface " +
  "[&>section:first-child_.container-page]:pt-8 [&>section:first-child_.container-page]:pb-14 " +
  "sm:[&>section:first-child_.container-page]:pt-10 sm:[&>section:first-child_.container-page]:pb-16";

/* ------------------------------------------------------------
   Sections — each resilient (a DB hiccup degrades gracefully)
   ------------------------------------------------------------ */

function renderSection(
  id: HomeSectionId,
  settings: StoreSettings
): ReactElement | null {
  switch (id) {
    case "categories":
      return (
        <Suspense fallback={<CategoriesSectionSkeleton />}>
          <CategoriesSection
            count={settings.homeCategoriesCount}
            offersEnabled={settings.offersEnabled}
            offersImage={settings.offersImage}
          />
        </Suspense>
      );
    case "deals":
      return (
        <Suspense fallback={<DealsSectionSkeleton />}>
          <DealsSection />
        </Suspense>
      );
    case "best_sellers":
      return (
        <Suspense fallback={<ProductCollectionSkeleton count={15} />}>
          <BestSellersSection />
        </Suspense>
      );
    case "category_showcase":
      return (
        <Suspense fallback={<ShowcaseSectionSkeleton />}>
          <CategoryShowcaseSection />
        </Suspense>
      );
    case "new_arrivals":
      return (
        <Suspense fallback={<ProductCollectionSkeleton count={10} />}>
          <NewArrivalsSection />
        </Suspense>
      );
    case "why_us":
      return <WhySection />;
    case "faq":
      return <FaqSection />;
    case "cta":
      return (
        <Suspense
          fallback={
            <CtaSectionView
              images={[]}
              offersEnabled={settings.offersEnabled}
            />
          }
        >
          <CtaSection offersEnabled={settings.offersEnabled} />
        </Suspense>
      );
    default:
      return null;
  }
}

/* ------------------------------------------------------------
   Home page — sections (order + visibility) come from settings
   ------------------------------------------------------------ */

export default async function HomePage() {
  const settings = await getStoreSettings();
  const siteUrl = getSiteUrl();

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: SITE.name,
        alternateName: SITE.nameLatin,
        url: siteUrl,
        logo: `${siteUrl}/bitora-mark-v2.png`,
        description: SITE.description,
        areaServed: "EG",
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: SITE.name,
        inLanguage: "ar",
        publisher: { "@id": `${siteUrl}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${siteUrl}/products?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  const sections = settings.homeSections.filter((s) => s.enabled);
  const heroEnabled = sections.some((section) => section.id === "hero");
  const contentSections = sections.filter((section) => section.id !== "hero");

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd),
        }}
      />

      {heroEnabled ? <Hero slides={settings.bannerImages} /> : null}

      <div className={HOME_FLOW_CLASS}>
        {contentSections.map((section) => {
          const node = renderSection(section.id, settings);
          return node ? <Fragment key={section.id}>{node}</Fragment> : null;
        })}
      </div>
    </>
  );
}
