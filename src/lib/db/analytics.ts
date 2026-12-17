import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VisitStats = {
  /** عدد الزوار الفريدين (كل الفترة) */
  uniqueVisitors: number;
  /** إجمالي الزيارات (الجلسات) */
  totalVisits: number;
  /** زيارات اليوم */
  visitsToday: number;
  /** متوسط مدة الزيارة بالثواني (آخر 30 يوم) */
  avgDurationSeconds: number;
};

/**
 * Dashboard visitor numbers via the SECURITY DEFINER RPC
 * (admin-only inside; see sql/06_visits_and_admin_password.sql).
 *
 * Returns null when the table/RPC is missing (SQL file not applied
 * yet) so the dashboard can show "—" instead of crashing.
 */
export async function getVisitStats(): Promise<VisitStats | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_visit_stats");
    if (error || !data) {
      console.error("[visits] stats rpc failed:", error?.message);
      return null;
    }

    const raw = data as Record<string, unknown>;
    const num = (key: string): number => {
      const n = Number(raw[key]);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    return {
      uniqueVisitors: num("unique_visitors"),
      totalVisits: num("total_visits"),
      visitsToday: num("visits_today"),
      avgDurationSeconds: num("avg_duration_seconds"),
    };
  } catch (err) {
    console.error("[visits] stats failed:", err);
    return null;
  }
}

/* ============================================================
   Analytics dashboard (migration 20261217200000)
   ============================================================ */

export type AnalyticsKpis = {
  visitors: number;
  visits: number;
  pageviews: number;
  avgVisitDurationSeconds: number;
  avgPageDurationSeconds: number;
  avgScroll: number;
  pagesPerVisit: number;
  bounceRate: number;
  productViews: number;
  productViewers: number;
  addToCart: number;
  addToWishlist: number;
  initiateCheckout: number;
  purchases: number;
  purchaseValue: number;
  eventsTotal: number;
  metaVisits: number;
  conversionRate: number;
};

export type AnalyticsDailyPoint = {
  day: string;
  visitors: number;
  visits: number;
  pageviews: number;
  purchases: number;
  purchaseValue: number;
};

export type AnalyticsFunnel = {
  productViews: number;
  productViewers: number;
  addToCart: number;
  addToCartVisitors: number;
  initiateCheckout: number;
  initiateCheckoutVisitors: number;
  purchases: number;
  purchaseVisitors: number;
  purchaseValue: number;
};

export type AnalyticsTopProduct = {
  productId: string | null;
  slug: string | null;
  name: string | null;
  views: number;
  uniqueVisitors: number;
  avgDurationSeconds: number;
  totalDurationSeconds: number;
  avgScroll: number;
  addToCart: number;
  wishlistAdds: number;
};

export type AnalyticsSource = {
  source: string;
  medium: string | null;
  campaign: string | null;
  visits: number;
  visitors: number;
  pageviews: number;
  metaVisits: number;
  purchases: number;
  purchaseValue: number;
};

export type AnalyticsBreakdown = {
  label: string;
  visits: number;
  visitors: number;
};

export type AnalyticsPageStat = {
  path: string;
  views: number;
  uniqueVisitors: number;
  avgDurationSeconds: number;
  avgScroll: number;
};

export type AnalyticsEventStat = {
  eventType: string;
  count: number;
  uniqueVisitors: number;
  purchaseValue: number;
};

export type AnalyticsOverview = {
  days: number;
  rangeStart: string;
  rangeEnd: string;
  kpis: AnalyticsKpis;
  daily: AnalyticsDailyPoint[];
  funnel: AnalyticsFunnel;
  topProducts: AnalyticsTopProduct[];
  sources: AnalyticsSource[];
  devices: AnalyticsBreakdown[];
  browsers: AnalyticsBreakdown[];
  operatingSystems: AnalyticsBreakdown[];
  pages: AnalyticsPageStat[];
  events: AnalyticsEventStat[];
};

export type AnalyticsSessionPage = {
  id: string;
  path: string;
  title: string | null;
  productId: string | null;
  productSlug: string | null;
  productName: string | null;
  durationSeconds: number;
  maxScroll: number;
  enteredAt: string;
};

export type AnalyticsSessionEvent = {
  id: string;
  eventType: string;
  productId: string | null;
  productSlug: string | null;
  path: string | null;
  value: number | null;
  currency: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AnalyticsSession = {
  visitId: string;
  visitorId: string;
  enteredAt: string;
  lastSeenAt: string;
  durationSeconds: number;
  landingPath: string | null;
  referrer: string | null;
  referrerHost: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  fbclid: string | null;
  gclid: string | null;
  deviceType: string | null;
  browser: string | null;
  os: string | null;
  screen: string | null;
  language: string | null;
  timezone: string | null;
  pageCount: number;
  eventCount: number;
  purchaseValue: number;
  pages: AnalyticsSessionPage[];
  events: AnalyticsSessionEvent[];
};

/* ---------------- defensive mappers ---------------- */

function obj(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function mapKpis(value: unknown): AnalyticsKpis {
  const raw = obj(value);
  return {
    visitors: num(raw.visitors),
    visits: num(raw.visits),
    pageviews: num(raw.pageviews),
    avgVisitDurationSeconds: num(raw.avg_visit_duration_seconds),
    avgPageDurationSeconds: num(raw.avg_page_duration_seconds),
    avgScroll: num(raw.avg_scroll),
    pagesPerVisit: num(raw.pages_per_visit),
    bounceRate: num(raw.bounce_rate),
    productViews: num(raw.product_views),
    productViewers: num(raw.product_viewers),
    addToCart: num(raw.add_to_cart),
    addToWishlist: num(raw.add_to_wishlist),
    initiateCheckout: num(raw.initiate_checkout),
    purchases: num(raw.purchases),
    purchaseValue: num(raw.purchase_value),
    eventsTotal: num(raw.events_total),
    metaVisits: num(raw.meta_visits),
    conversionRate: num(raw.conversion_rate),
  };
}

function mapFunnel(value: unknown): AnalyticsFunnel {
  const raw = obj(value);
  return {
    productViews: num(raw.product_views),
    productViewers: num(raw.product_viewers),
    addToCart: num(raw.add_to_cart),
    addToCartVisitors: num(raw.add_to_cart_visitors),
    initiateCheckout: num(raw.initiate_checkout),
    initiateCheckoutVisitors: num(raw.initiate_checkout_visitors),
    purchases: num(raw.purchases),
    purchaseVisitors: num(raw.purchase_visitors),
    purchaseValue: num(raw.purchase_value),
  };
}

function mapDaily(value: unknown): AnalyticsDailyPoint[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      day: text(raw.day),
      visitors: num(raw.visitors),
      visits: num(raw.visits),
      pageviews: num(raw.pageviews),
      purchases: num(raw.purchases),
      purchaseValue: num(raw.purchase_value),
    };
  });
}

function mapTopProducts(value: unknown): AnalyticsTopProduct[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      productId: str(raw.product_id),
      slug: str(raw.slug),
      name: str(raw.name),
      views: num(raw.views),
      uniqueVisitors: num(raw.unique_visitors),
      avgDurationSeconds: num(raw.avg_duration_seconds),
      totalDurationSeconds: num(raw.total_duration_seconds),
      avgScroll: num(raw.avg_scroll),
      addToCart: num(raw.add_to_cart),
      wishlistAdds: num(raw.wishlist_adds),
    };
  });
}

function mapSources(value: unknown): AnalyticsSource[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      source: text(raw.source) || "direct",
      medium: str(raw.medium),
      campaign: str(raw.campaign),
      visits: num(raw.visits),
      visitors: num(raw.visitors),
      pageviews: num(raw.pageviews),
      metaVisits: num(raw.meta_visits),
      purchases: num(raw.purchases),
      purchaseValue: num(raw.purchase_value),
    };
  });
}

function mapBreakdown(value: unknown): AnalyticsBreakdown[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      label: text(raw.label) || "unknown",
      visits: num(raw.visits),
      visitors: num(raw.visitors),
    };
  });
}

function mapPages(value: unknown): AnalyticsPageStat[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      path: text(raw.path),
      views: num(raw.views),
      uniqueVisitors: num(raw.unique_visitors),
      avgDurationSeconds: num(raw.avg_duration_seconds),
      avgScroll: num(raw.avg_scroll),
    };
  });
}

function mapEvents(value: unknown): AnalyticsEventStat[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      eventType: text(raw.event_type),
      count: num(raw.count),
      uniqueVisitors: num(raw.unique_visitors),
      purchaseValue: num(raw.purchase_value),
    };
  });
}

function mapSessionPages(value: unknown): AnalyticsSessionPage[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      id: text(raw.id),
      path: text(raw.path),
      title: str(raw.title),
      productId: str(raw.product_id),
      productSlug: str(raw.product_slug),
      productName: str(raw.product_name),
      durationSeconds: num(raw.duration_seconds),
      maxScroll: num(raw.max_scroll),
      enteredAt: text(raw.entered_at),
    };
  });
}

function mapSessionEvents(value: unknown): AnalyticsSessionEvent[] {
  return arr(value).map((row) => {
    const raw = obj(row);
    return {
      id: text(raw.id),
      eventType: text(raw.event_type),
      productId: str(raw.product_id),
      productSlug: str(raw.product_slug),
      path: str(raw.path),
      value: raw.value === null || raw.value === undefined ? null : num(raw.value),
      currency: text(raw.currency) || "EGP",
      metadata: obj(raw.metadata),
      createdAt: text(raw.created_at),
    };
  });
}

/**
 * Admin-only analytics overview (KPIs, daily series, funnel, top
 * products, acquisition sources, devices, pages, events).
 * Returns null when the migration/RPC is not applied yet.
 */
export async function getAnalyticsOverview(
  days = 7
): Promise<AnalyticsOverview | null> {
  const safeDays = Math.min(90, Math.max(1, Math.floor(days) || 7));

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_analytics_overview", {
      p_days: safeDays,
    });

    if (error || !data) {
      console.error("[analytics] overview rpc failed:", error?.message);
      return null;
    }

    const raw = obj(data);
    return {
      days: num(raw.days) || safeDays,
      rangeStart: text(raw.range_start),
      rangeEnd: text(raw.range_end),
      kpis: mapKpis(raw.kpis),
      daily: mapDaily(raw.daily),
      funnel: mapFunnel(raw.funnel),
      topProducts: mapTopProducts(raw.top_products),
      sources: mapSources(raw.sources),
      devices: mapBreakdown(raw.devices),
      browsers: mapBreakdown(raw.browsers),
      operatingSystems: mapBreakdown(raw.operating_systems),
      pages: mapPages(raw.pages),
      events: mapEvents(raw.events),
    };
  } catch (err) {
    console.error("[analytics] overview failed:", err);
    return null;
  }
}

/** Admin-only list of recent sessions with their pageviews/events. */
export async function getAnalyticsSessions(
  limit = 50
): Promise<AnalyticsSession[]> {
  const safeLimit = Math.min(200, Math.max(1, Math.floor(limit) || 50));

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_analytics_sessions", {
      p_limit: safeLimit,
    });

    if (error || !data) {
      console.error("[analytics] sessions rpc failed:", error?.message);
      return [];
    }

    return arr(data).map((row) => {
      const raw = obj(row);
      return {
        visitId: text(raw.visit_id),
        visitorId: text(raw.visitor_id),
        enteredAt: text(raw.entered_at),
        lastSeenAt: text(raw.last_seen_at),
        durationSeconds: num(raw.duration_seconds),
        landingPath: str(raw.landing_path),
        referrer: str(raw.referrer),
        referrerHost: str(raw.referrer_host),
        source: str(raw.source),
        medium: str(raw.medium),
        campaign: str(raw.campaign),
        content: str(raw.content),
        term: str(raw.term),
        fbclid: str(raw.fbclid),
        gclid: str(raw.gclid),
        deviceType: str(raw.device_type),
        browser: str(raw.browser),
        os: str(raw.os),
        screen: str(raw.screen),
        language: str(raw.language),
        timezone: str(raw.timezone),
        pageCount: num(raw.page_count),
        eventCount: num(raw.event_count),
        purchaseValue: num(raw.purchase_value),
        pages: mapSessionPages(raw.pages),
        events: mapSessionEvents(raw.events),
      };
    });
  } catch (err) {
    console.error("[analytics] sessions failed:", err);
    return [];
  }
}
