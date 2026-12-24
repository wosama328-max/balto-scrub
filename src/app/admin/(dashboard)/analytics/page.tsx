import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  Clock,
  Eye,
  Globe,
  Heart,
  Layers,
  Monitor,
  MousePointerClick,
  Percent,
  ReceiptText,
  Search,
  ShoppingBag,
  Smartphone,
  Timer,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  getAnalyticsOverview,
  getAnalyticsSessions,
  type AnalyticsBreakdown,
  type AnalyticsSession,
} from "@/lib/db/analytics";
import {
  STORE_TIMEZONE,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPrice,
  parseDateOnly,
} from "@/lib/format";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const DAY_OPTIONS = [7, 14, 30, 90] as const;

const EVENT_LABELS: Record<string, string> = {
  view_content: "مشاهدة منتج",
  add_to_cart: "إضافة للسلة",
  remove_from_cart: "حذف من السلة",
  add_to_wishlist: "إضافة للمفضلة",
  remove_from_wishlist: "إزالة من المفضلة",
  search: "بحث",
  initiate_checkout: "بدء إتمام الطلب",
  purchase: "طلب مكتمل",
  submit_review: "إرسال تقييم",
};

const DEVICE_LABELS: Record<string, string> = {
  mobile: "موبايل",
  tablet: "تابلت",
  desktop: "كمبيوتر",
  unknown: "غير معروف",
};

function dayLabel(day: string): string {
  try {
    const date = parseDateOnly(day);
    return new Intl.DateTimeFormat("ar-EG", {
      numberingSystem: "latn",
      timeZone: STORE_TIMEZONE,
      day: "2-digit",
      month: "2-digit",
    }).format(date);
  } catch {
    return day;
  }
}

function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type;
}

function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="card-surface p-4">
      <div className="flex items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface">
          <Icon className="size-4.5 text-brand-ink" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-muted">{label}</p>
          <p className="mt-0.5 truncate text-lg font-bold tabular-nums text-ink sm:text-xl">
            {value}
          </p>
        </div>
      </div>
      {hint ? (
        <p className="mt-2 text-[11px] leading-5 text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card-surface min-w-0 p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="font-bold">{title}</h2>
        {description ? (
          <p className="mt-1 text-xs leading-6 text-muted">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function BreakdownList({ rows }: { rows: AnalyticsBreakdown[] }) {
  if (rows.length === 0) {
    return <p className="text-xs leading-6 text-muted">لا توجد بيانات بعد.</p>;
  }
  const max = Math.max(...rows.map((row) => row.visits), 1);

  return (
    <ul className="space-y-3">
      {rows.slice(0, 8).map((row) => (
        <li key={row.label}>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-medium text-ink/80">
              {DEVICE_LABELS[row.label] ?? row.label}
            </span>
            <span className="shrink-0 tabular-nums text-muted">
              {formatNumber(row.visits)} زيارة · {formatNumber(row.visitors)} زائر
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-brand-ink"
              style={{ width: `${Math.max(4, (row.visits / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function SessionDetails({ session }: { session: AnalyticsSession }) {
  const metaRows: { label: string; value: string }[] = [
    { label: "المصدر", value: session.source ?? "direct" },
    { label: "الوسيط", value: session.medium ?? "—" },
    { label: "الحملة", value: session.campaign ?? "—" },
    { label: "المحتوى", value: session.content ?? "—" },
    { label: "الكلمة المفتاحية", value: session.term ?? "—" },
    { label: "fbclid", value: session.fbclid ?? "—" },
    { label: "gclid", value: session.gclid ?? "—" },
    { label: "نوع الجهاز", value: DEVICE_LABELS[session.deviceType ?? "unknown"] ?? session.deviceType ?? "—" },
    { label: "المتصفح", value: session.browser ?? "—" },
    { label: "نظام التشغيل", value: session.os ?? "—" },
    { label: "الشاشة", value: session.screen ?? "—" },
    { label: "اللغة", value: session.language ?? "—" },
    { label: "المنطقة الزمنية", value: session.timezone ?? "—" },
    { label: "مصدر الإحالة", value: session.referrerHost ?? session.referrer ?? "مباشر" },
    { label: "Visitor ID", value: session.visitorId },
    { label: "Visit ID", value: session.visitId },
  ];

  return (
    <details className="group rounded-lg border border-line bg-white">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 transition-colors hover:bg-surface/70 [&::-webkit-details-marker]:hidden">
        <span className="text-xs font-semibold tabular-nums text-ink">
          {session.enteredAt ? formatDateTime(session.enteredAt) : "—"}
        </span>
        <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-ink/80">
          {session.source ?? "direct"}
          {session.medium ? ` / ${session.medium}` : ""}
          {session.campaign ? ` / ${session.campaign}` : ""}
        </span>
        <span
          dir="ltr"
          className="max-w-[220px] truncate font-mono text-[11px] text-muted"
        >
          {session.landingPath ?? "/"}
        </span>
        <span className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
          <span>{formatDuration(session.durationSeconds)}</span>
          <span>{formatNumber(session.pageCount)} صفحة</span>
          <span>{formatNumber(session.eventCount)} حدث</span>
          {session.purchaseValue > 0 ? (
            <span className="font-bold text-brand-ink">
              {formatPrice(session.purchaseValue)}
            </span>
          ) : null}
        </span>
      </summary>

      <div className="space-y-5 border-t border-line px-4 py-4">
        <dl className="grid grid-cols-1 gap-x-5 gap-y-2 text-xs sm:grid-cols-2 xl:grid-cols-4">
          {metaRows.map((row) => (
            <div key={row.label} className="min-w-0">
              <dt className="text-muted">{row.label}</dt>
              <dd
                dir="auto"
                className="mt-0.5 truncate font-medium text-ink/85"
                title={row.value}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        <div>
          <h3 className="mb-2 text-xs font-bold text-ink">
            الصفحات ({formatNumber(session.pages.length)})
          </h3>
          {session.pages.length === 0 ? (
            <p className="text-xs text-muted">لا توجد مشاهدات صفحات مسجلة.</p>
          ) : (
            <ul className="space-y-1.5">
              {session.pages.map((page) => (
                <li
                  key={page.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface/50 px-3 py-2 text-[11px]"
                >
                  <span
                    dir="ltr"
                    className="max-w-[260px] truncate font-mono font-semibold text-ink"
                    title={page.path}
                  >
                    {page.path}
                  </span>
                  {page.productName ? (
                    <span className="truncate text-brand-ink">
                      {page.productName}
                    </span>
                  ) : null}
                  <span className="ms-auto flex shrink-0 items-center gap-3 text-muted">
                    <span>{formatDuration(page.durationSeconds)}</span>
                    <span>تمرير {formatNumber(page.maxScroll)}%</span>
                    <span className="tabular-nums">
                      {page.enteredAt ? formatDateTime(page.enteredAt) : ""}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-xs font-bold text-ink">
            الأحداث ({formatNumber(session.events.length)})
          </h3>
          {session.events.length === 0 ? (
            <p className="text-xs text-muted">لا توجد أحداث مسجلة في هذه الجلسة.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {session.events.map((event) => (
                <li
                  key={event.id}
                  className="flex items-center gap-1.5 rounded-md border border-line bg-surface/60 px-2 py-1 text-[11px]"
                  title={`${formatDateTime(event.createdAt)}${event.path ? ` — ${event.path}` : ""}`}
                >
                  <span
                    className={cn(
                      "font-semibold",
                      event.eventType === "purchase"
                        ? "text-brand-ink"
                        : "text-ink/80"
                    )}
                  >
                    {eventLabel(event.eventType)}
                  </span>
                  {event.value !== null && event.value > 0 ? (
                    <span className="tabular-nums text-muted">
                      {formatPrice(event.value)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const sp = await searchParams;
  const requestedDays = Number(sp.days);
  const days = (DAY_OPTIONS as readonly number[]).includes(requestedDays)
    ? requestedDays
    : 7;

  const [overview, sessions] = await Promise.all([
    getAnalyticsOverview(days),
    getAnalyticsSessions(50),
  ]);

  const daysTabs = (
    <nav className="flex flex-wrap gap-1.5" aria-label="فترة التحليلات">
      {DAY_OPTIONS.map((option) => (
        <Link
          key={option}
          href={`/admin/analytics?days=${option}`}
          scroll={false}
          className={cn(
            "rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors",
            option === days
              ? "border-brand-ink bg-brand-soft text-brand-ink"
              : "border-line bg-white text-ink/70 hover:border-brand-line hover:text-brand-ink"
          )}
          aria-current={option === days ? "page" : undefined}
        >
          آخر {formatNumber(option)} يوم
        </Link>
      ))}
    </nav>
  );

  if (!overview) {
    return (
      <div className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">تحليلات الزوار والإعلانات</h1>
            <p className="mt-1 text-sm text-muted">
              سلوك الزوار، مدة البقاء، السلة والطلبات، ومصادر الحملات
            </p>
          </div>
          {daysTabs}
        </header>

        <div className="card-surface flex items-start gap-3 p-5 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div>
            <p className="font-bold">بيانات التحليلات غير جاهزة</p>
            <p className="mt-1 leading-7 text-muted">
              يبدو أن migration التحليلات لم يُطبَّق بعد على قاعدة البيانات.
              شغّل{" "}
              <code dir="ltr" className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs">
                20261217200000_bitora_analytics_meta.sql
              </code>{" "}
              ثم أعد تحميل الصفحة.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { kpis, daily, funnel, topProducts, sources, devices, browsers, operatingSystems, pages, events } = overview;
  const maxDaily = Math.max(...daily.map((day) => Math.max(day.visits, day.pageviews)), 1);
  const funnelSteps = [
    {
      label: "مشاهدات المنتجات",
      value: funnel.productViewers,
      detail: `${formatNumber(funnel.productViews)} مشاهدة`,
    },
    {
      label: "أضافوا للسلة",
      value: funnel.addToCartVisitors,
      detail: `${formatNumber(funnel.addToCart)} إضافة`,
    },
    {
      label: "بدأوا إتمام الطلب",
      value: funnel.initiateCheckoutVisitors,
      detail: `${formatNumber(funnel.initiateCheckout)} عملية`,
    },
    {
      label: "أتموا الطلب",
      value: funnel.purchaseVisitors,
      detail: `${formatNumber(funnel.purchases)} طلب`,
    },
  ];
  const funnelMax = Math.max(...funnelSteps.map((step) => step.value), 1);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">تحليلات الزوار والإعلانات</h1>
          <p className="mt-1 text-sm text-muted">
            الفترة: {dayLabel(overview.rangeStart)} → {dayLabel(overview.rangeEnd)} —
            تتبّع الصفحات، المنتجات، السلة، الطلبات، وحملات ميتا
          </p>
        </div>
        {daysTabs}
      </header>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        <KpiCard
          icon={Users}
          label="زوار فريدون"
          value={formatNumber(kpis.visitors)}
          hint={`${formatNumber(kpis.visits)} جلسة`}
        />
        <KpiCard
          icon={Activity}
          label="الجلسات"
          value={formatNumber(kpis.visits)}
          hint={`زيارات ميتا: ${formatNumber(kpis.metaVisits)}`}
        />
        <KpiCard
          icon={Eye}
          label="مشاهدات الصفحات"
          value={formatNumber(kpis.pageviews)}
          hint={`${formatNumber(kpis.pagesPerVisit)} صفحة / جلسة`}
        />
        <KpiCard
          icon={Percent}
          label="معدل الارتداد"
          value={`${formatNumber(kpis.bounceRate)}%`}
          hint="جلسات بصفحة واحدة"
        />
        <KpiCard
          icon={Clock}
          label="متوسط مدة الزيارة"
          value={formatDuration(kpis.avgVisitDurationSeconds)}
          hint="إجمالي وقت الجلسة"
        />
        <KpiCard
          icon={Timer}
          label="متوسط مدة الصفحة"
          value={formatDuration(kpis.avgPageDurationSeconds)}
          hint={`متوسط التمرير ${formatNumber(kpis.avgScroll)}%`}
        />
        <KpiCard
          icon={TrendingUp}
          label="معدل التحويل"
          value={`${formatNumber(kpis.conversionRate)}%`}
          hint="طلبات لكل جلسة"
        />
        <KpiCard
          icon={ReceiptText}
          label="الطلبات المكتملة"
          value={formatNumber(kpis.purchases)}
          hint={formatPrice(kpis.purchaseValue)}
        />
        <KpiCard
          icon={Eye}
          label="مشاهدات المنتجات"
          value={formatNumber(kpis.productViews)}
          hint={`${formatNumber(kpis.productViewers)} زائر مهتم`}
        />
        <KpiCard
          icon={ShoppingBag}
          label="إضافات للسلة"
          value={formatNumber(kpis.addToCart)}
          hint={`${formatNumber(kpis.addToWishlist)} إضافة للمفضلة`}
        />
        <KpiCard
          icon={MousePointerClick}
          label="بدء إتمام الطلب"
          value={formatNumber(kpis.initiateCheckout)}
          hint="وصول لصفحة الدفع"
        />
        <KpiCard
          icon={Heart}
          label="إجمالي الأحداث"
          value={formatNumber(kpis.eventsTotal)}
          hint="كل أحداث السلوك المسجلة"
        />
      </div>

      {/* Daily chart */}
      <Section
        title="النشاط اليومي"
        description="الأخضر = الجلسات، الداكن = مشاهدات الصفحات"
      >
        <div className="overflow-x-auto pb-1" dir="ltr">
          <div
            className="flex items-end gap-1.5"
            style={{ minWidth: `${Math.max(100, daily.length * 34)}px` }}
          >
            {daily.map((day) => {
              const visitsPct = day.visits > 0 ? Math.max(3, (day.visits / maxDaily) * 100) : 0;
              const pvPct = day.pageviews > 0 ? Math.max(3, (day.pageviews / maxDaily) * 100) : 0;
              return (
                <div
                  key={day.day}
                  className="flex flex-1 flex-col items-center gap-1.5"
                  title={`${dayLabel(day.day)} — زيارات: ${formatNumber(day.visits)} · مشاهدات: ${formatNumber(day.pageviews)} · طلبات: ${formatNumber(day.purchases)}`}
                >
                  <div className="flex h-36 w-full items-end justify-center gap-0.5">
                    <div
                      className="w-1/2 max-w-3 rounded-t-sm bg-brand-ink/70"
                      style={{ height: `${pvPct}%` }}
                    />
                    <div
                      className="w-1/2 max-w-3 rounded-t-sm bg-brand"
                      style={{ height: `${visitsPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] leading-4 tabular-nums text-muted">
                    {daily.length > 14 ? dayLabel(day.day).split("/")[0] : dayLabel(day.day)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {daily.every((day) => day.visits === 0) ? (
          <p className="mt-3 text-xs text-muted">
            لا توجد زيارات مسجلة في هذه الفترة بعد.
          </p>
        ) : null}
      </Section>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        {/* Funnel */}
        <Section
          title="مسار التحويل (الفانل)"
          description="عدد الزوار الفريدين في كل خطوة خلال الفترة المحددة"
        >
          <ol className="space-y-4">
            {funnelSteps.map((step, index) => (
              <li key={step.label}>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-ink">
                    <span className="me-1.5 inline-grid size-5 place-items-center rounded-md bg-surface text-[10px] text-muted">
                      {index + 1}
                    </span>
                    {step.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">
                    <b className="text-ink">{formatNumber(step.value)}</b> زائر · {step.detail}
                  </span>
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      index === funnelSteps.length - 1 ? "bg-brand-ink" : "bg-brand"
                    )}
                    style={{
                      width: step.value > 0 ? `${Math.max(4, (step.value / funnelMax) * 100)}%` : "0%",
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-lg border border-line bg-surface/60 px-3.5 py-2.5 text-[11px] leading-6 text-muted">
            قيمة الطلبات: <b className="text-brand-ink">{formatPrice(funnel.purchaseValue)}</b>
            {" · "}
            التحويل من مشاهدة منتج لطلب:{" "}
            <b className="text-ink">
              {funnel.productViewers > 0
                ? `${formatNumber(Math.round((funnel.purchaseVisitors / funnel.productViewers) * 1000) / 10)}%`
                : "—"}
            </b>
          </p>
        </Section>

        {/* Acquisition sources */}
        <Section
          title="أجهزة الزوار"
          description="توزيع الجلسات حسب نوع الجهاز"
        >
          <BreakdownList rows={devices} />
        </Section>
      </div>

      {/* Top products */}
      <Section
        title="المنتجات الأكثر مشاهدة وتفاعلًا"
        description="مدة البقاء والتمرير وإضافات السلة والمفضلة لكل منتج"
      >
        {topProducts.length === 0 ? (
          <p className="text-xs leading-6 text-muted">
            لا توجد مشاهدات منتجات مسجلة بعد — افتح صفحة منتج لتظهر هنا.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-start text-xs text-muted">
                  <th className="py-2 pe-3 text-start font-medium">المنتج</th>
                  <th className="px-2 py-2 text-center font-medium">مشاهدات</th>
                  <th className="px-2 py-2 text-center font-medium">زوار</th>
                  <th className="px-2 py-2 text-center font-medium">متوسط المدة</th>
                  <th className="px-2 py-2 text-center font-medium">التمرير</th>
                  <th className="px-2 py-2 text-center font-medium">للسلة</th>
                  <th className="ps-2 py-2 text-center font-medium">للمفضلة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {topProducts.map((product) => (
                  <tr key={product.productId ?? product.slug ?? product.name}>
                    <td className="max-w-[260px] truncate py-2.5 pe-3">
                      {product.slug ? (
                        <Link
                          href={`/products/${product.slug}`}
                          target="_blank"
                          className="font-medium text-ink transition-colors hover:text-brand-ink"
                        >
                          {product.name ?? product.slug}
                        </Link>
                      ) : (
                        <span className="font-medium text-ink">{product.name ?? "—"}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-center font-semibold tabular-nums">
                      {formatNumber(product.views)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(product.uniqueVisitors)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatDuration(product.avgDurationSeconds)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(product.avgScroll)}%
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-brand-ink">
                      {formatNumber(product.addToCart)}
                    </td>
                    <td className="ps-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(product.wishlistAdds)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Sources */}
      <Section
        title="المصادر والحملات الإعلانية"
        description="من أين يأتي الزوار؟ يشمل fbclid وأكواد UTM ومصادر الإحالة"
      >
        {sources.length === 0 ? (
          <p className="text-xs leading-6 text-muted">لا توجد بيانات مصادر بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th className="py-2 pe-3 text-start font-medium">المصدر</th>
                  <th className="px-2 py-2 text-start font-medium">الوسيط</th>
                  <th className="px-2 py-2 text-start font-medium">الحملة</th>
                  <th className="px-2 py-2 text-center font-medium">جلسات</th>
                  <th className="px-2 py-2 text-center font-medium">زوار</th>
                  <th className="px-2 py-2 text-center font-medium">صفحات</th>
                  <th className="px-2 py-2 text-center font-medium">ميتا</th>
                  <th className="px-2 py-2 text-center font-medium">طلبات</th>
                  <th className="ps-2 py-2 text-center font-medium">قيمة الطلبات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {sources.map((source, index) => (
                  <tr key={`${source.source}-${source.medium ?? ""}-${source.campaign ?? ""}-${index}`}>
                    <td className="py-2.5 pe-3 font-medium text-ink">
                      <span dir="ltr" className="inline-block">
                        {source.source}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-muted">
                      <span dir="ltr" className="inline-block">
                        {source.medium ?? "—"}
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate px-2 py-2.5 text-muted">
                      <span dir="ltr" className="inline-block" title={source.campaign ?? undefined}>
                        {source.campaign ?? "—"}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-center font-semibold tabular-nums">
                      {formatNumber(source.visits)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(source.visitors)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(source.pageviews)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                      {formatNumber(source.metaVisits)}
                    </td>
                    <td className="px-2 py-2.5 text-center tabular-nums text-brand-ink">
                      {formatNumber(source.purchases)}
                    </td>
                    <td className="ps-2 py-2.5 text-center tabular-nums font-semibold">
                      {source.purchaseValue > 0 ? formatPrice(source.purchaseValue) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Devices + browsers + OS */}
      <div className="grid gap-6 md:grid-cols-3">
        <Section title="المتصفحات">
          <BreakdownList rows={browsers} />
        </Section>
        <Section title="أنظمة التشغيل">
          <BreakdownList rows={operatingSystems} />
        </Section>
        <Section title="أجهزة الزوار">
          <BreakdownList rows={devices} />
        </Section>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        {/* Pages */}
        <Section
          title="أكثر الصفحات زيارة"
          description="مشاهدات، زوار فريدون، ومتوسط مدة البقاء والتمرير"
        >
          {pages.length === 0 ? (
            <p className="text-xs leading-6 text-muted">لا توجد مشاهدات صفحات بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th className="py-2 pe-3 text-start font-medium">الصفحة</th>
                    <th className="px-2 py-2 text-center font-medium">مشاهدات</th>
                    <th className="px-2 py-2 text-center font-medium">زوار</th>
                    <th className="px-2 py-2 text-center font-medium">المدة</th>
                    <th className="ps-2 py-2 text-center font-medium">التمرير</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {pages.map((page) => (
                    <tr key={page.path}>
                      <td className="max-w-[260px] truncate py-2.5 pe-3">
                        <span
                          dir="ltr"
                          className="inline-block max-w-full truncate align-middle font-mono text-xs text-ink"
                          title={page.path}
                        >
                          {page.path}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold tabular-nums">
                        {formatNumber(page.views)}
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                        {formatNumber(page.uniqueVisitors)}
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                        {formatDuration(page.avgDurationSeconds)}
                      </td>
                      <td className="ps-2 py-2.5 text-center tabular-nums text-muted">
                        {formatNumber(page.avgScroll)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        {/* Events */}
        <Section
          title="أحداث السلوك"
          description="كل حدث يُسجَّل مرة واحدة (إضافة للسلة، بحث، بدء الدفع...)"
        >
          {events.length === 0 ? (
            <p className="text-xs leading-6 text-muted">لا توجد أحداث مسجلة بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th className="py-2 pe-3 text-start font-medium">الحدث</th>
                    <th className="px-2 py-2 text-center font-medium">المرات</th>
                    <th className="px-2 py-2 text-center font-medium">زوار</th>
                    <th className="ps-2 py-2 text-center font-medium">القيمة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {events.map((event) => (
                    <tr key={event.eventType}>
                      <td className="py-2.5 pe-3 font-medium text-ink">
                        {eventLabel(event.eventType)}
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold tabular-nums">
                        {formatNumber(event.count)}
                      </td>
                      <td className="px-2 py-2.5 text-center tabular-nums text-muted">
                        {formatNumber(event.uniqueVisitors)}
                      </td>
                      <td className="ps-2 py-2.5 text-center tabular-nums">
                        {event.purchaseValue > 0 ? formatPrice(event.purchaseValue) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>

      {/* Sessions */}
      <Section
        title="آخر الجلسات"
        description="اضغط على أي جلسة لعرض تفاصيل الصفحات والأحداث والمصدر والمدة"
      >
        {sessions.length === 0 ? (
          <p className="text-xs leading-6 text-muted">
            لا توجد جلسات مسجلة بعد — افتح الموقع في نافذة جديدة ليظهر أول زائر.
          </p>
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => (
              <SessionDetails key={session.visitId} session={session} />
            ))}
          </div>
        )}
      </Section>

      {/* Quick links */}
      <div className="flex flex-wrap gap-3">
        <Link
          href="/admin"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink/80 transition-colors hover:border-brand-line hover:text-brand-ink"
        >
          <BarChart3 className="size-4" aria-hidden />
          لوحة التحكم
        </Link>
        <Link
          href="/admin/settings"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink/80 transition-colors hover:border-brand-line hover:text-brand-ink"
        >
          <Globe className="size-4" aria-hidden />
          إعدادات Meta Pixel
        </Link>
        <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-xs text-muted">
          <Smartphone className="size-4" aria-hidden />
          <Monitor className="size-4" aria-hidden />
          <Layers className="size-4" aria-hidden />
          <Search className="size-4" aria-hidden />
          <Banknote className="size-4" aria-hidden />
          <MousePointerClick className="size-4" aria-hidden />
        </span>
      </div>
    </div>
  );
}
