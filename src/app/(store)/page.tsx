import { Fragment, Suspense, type ReactElement } from "react";
import type { Metadata } from "next";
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
import { JsonLd } from "@/components/seo/json-ld";
import { homePageSchema } from "@/lib/structured-data";
import { absoluteUrl, buildOpenGraph, buildRobots, buildTwitter } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: {
    canonical: absoluteUrl("/"),
    languages: { "ar-EG": absoluteUrl("/"), "x-default": absoluteUrl("/") },
  },
  openGraph: buildOpenGraph({
    title: `${SITE.name} | ${SITE.tagline}`,
    description: SITE.description,
    url: absoluteUrl("/"),
  }),
  twitter: buildTwitter({
    title: `${SITE.name} | ${SITE.tagline}`,
    description: SITE.description,
  }),
  robots: buildRobots(),
};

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
  const sections = settings.homeSections.filter((s) => s.enabled);
  const heroEnabled = sections.some((section) => section.id === "hero");
  const contentSections = sections.filter((section) => section.id !== "hero");

  const jsonLd = homePageSchema({
    email: settings.storeEmail,
    phone: settings.storePhone,
    sameAs: [settings.facebookUrl, settings.instagramUrl],
    includeFaq: sections.some((section) => section.id === "faq"),
  });

  return (
    <>
      <JsonLd data={jsonLd} />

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
