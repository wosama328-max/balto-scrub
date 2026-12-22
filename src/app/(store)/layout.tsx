import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { MaintenanceView } from "@/components/layout/maintenance-view";
import { MaintenanceBanner } from "@/components/layout/maintenance-banner";
import { AnalyticsTracker } from "@/components/analytics/analytics-tracker";
import { GoogleAnalytics } from "@/components/analytics/google-analytics";
import { GoogleTagManager } from "@/components/analytics/google-tag-manager";
import { MetaPixel } from "@/components/analytics/meta-pixel";
import { getStoreSettings } from "@/lib/db/settings";
import { normalizeMetaPixelId } from "@/lib/meta/events";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Public GTM container ID for Bitora; override with NEXT_PUBLIC_GTM_ID.
const DEFAULT_GTM_ID = "GTM-PS6DKF2G";

// While the store is closed for maintenance, keep the closed store
// out of search results.
export async function generateMetadata(): Promise<Metadata> {
  const settings = await getStoreSettings();
  if (settings.maintenanceMode) {
    return { robots: { index: false, follow: false } };
  }
  return {};
}

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const settings = await getStoreSettings();

  // Maintenance mode: visitors see the maintenance page. Admins can
  // still preview the store (to verify changes) with a banner.
  if (settings.maintenanceMode) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return <MaintenanceView settings={settings} />;
    }

    return (
      <div className="flex min-h-dvh flex-col">
        <MaintenanceBanner />
        <Header />
        <main className="flex-1">{children}</main>
        <Footer settings={settings} />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <GoogleTagManager
        gtmId={process.env.NEXT_PUBLIC_GTM_ID?.trim() || DEFAULT_GTM_ID}
      />
      <Suspense fallback={null}>
        <MetaPixel
          pixelId={normalizeMetaPixelId(
            settings.metaPixelId ?? process.env.NEXT_PUBLIC_META_PIXEL_ID
          )}
        />
        {process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ||
        process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ? (
          <GoogleAnalytics
            measurementId={process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
            adsId={process.env.NEXT_PUBLIC_GOOGLE_ADS_ID}
          />
        ) : null}
        <AnalyticsTracker />
      </Suspense>
      {settings.announcement ? (
        <AnnouncementBar text={settings.announcement} />
      ) : null}
      <Header />
      <main className="flex-1">{children}</main>
      <Footer settings={settings} />
    </div>
  );
}
