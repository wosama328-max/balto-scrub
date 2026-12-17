"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { saveSettingsAction } from "@/actions/admin/settings";
import { verifyOperationPasswordAction } from "@/actions/admin/security";
import { compressImageFile } from "@/lib/image-resize";
import { cn } from "@/lib/utils";
import {
  HOME_SECTION_IDS,
  HOME_SECTION_LABELS,
  type HomeSectionSetting,
  type StoreSettings,
} from "@/lib/settings-shared";
import type { SettingsFormState } from "@/lib/checkout-types";

const INITIAL_STATE: SettingsFormState = { status: "idle" };

const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

const HOME_CATEGORIES_OPTIONS = [
  { value: "all", label: "كل التصنيفات" },
  ...[2, 3, 4, 5, 6, 8, 10, 12].map((n) => ({
    value: String(n),
    label: `${n} تصنيفات`,
  })),
];

function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-0.5 text-xs text-muted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6.5 w-11 shrink-0 cursor-pointer rounded-full border transition-colors",
          checked ? "border-brand-ink bg-brand" : "border-line bg-surface"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full transition-all",
            checked
              ? "start-[calc(100%-1.375rem)] bg-white shadow-sm"
              : "start-0.5 border border-line bg-white"
          )}
          aria-hidden
        />
      </button>
    </div>
  );
}

export function SettingsForm({ initial }: { initial: StoreSettings }) {
  const [state, formAction, isPending] = useActionState(
    saveSettingsAction,
    INITIAL_STATE
  );

  const [maintenanceMode, setMaintenanceMode] = useState(
    initial.maintenanceMode
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    initial.maintenanceMessage
  );
  const [announcement, setAnnouncement] = useState(initial.announcement ?? "");
  const [storePhone, setStorePhone] = useState(initial.storePhone ?? "");
  const [storeEmail, setStoreEmail] = useState(initial.storeEmail ?? "");
  const [whatsapp, setWhatsapp] = useState(initial.whatsapp ?? "");
  const [facebookUrl, setFacebookUrl] = useState(initial.facebookUrl ?? "");
  const [instagramUrl, setInstagramUrl] = useState(initial.instagramUrl ?? "");
  const [shippingNote, setShippingNote] = useState(initial.shippingNote);
  const [metaPixelId, setMetaPixelId] = useState(initial.metaPixelId ?? "");

  const [homeSections, setHomeSections] = useState<HomeSectionSetting[]>(
    initial.homeSections.length > 0
      ? initial.homeSections
      : HOME_SECTION_IDS.map((id) => ({ id, enabled: true }))
  );

  // بانر الصفحة الرئيسية (صور متعددة)
  const [bannerImages, setBannerImages] = useState<string[]>(
    initial.bannerImages ?? []
  );
  const [pendingBanners, setPendingBanners] = useState<
    { file: File; preview: string }[]
  >([]);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!bannerInputRef.current) return;
    try {
      const dt = new DataTransfer();
      pendingBanners.forEach((item) => dt.items.add(item.file));
      bannerInputRef.current.files = dt.files;
    } catch {
      /* older browsers: the originally selected files are submitted */
    }
  }, [pendingBanners]);

  async function addBannerFiles(files: File[]) {
    if (files.length === 0) return;
    const compressed = await Promise.all(files.map((f) => compressImageFile(f)));
    const next = compressed.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setPendingBanners((prev) => [...prev, ...next]);
  }

  function removePendingBanner(index: number) {
    setPendingBanners((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  }

  // بطاقة العروض في قسم التصنيفات
  const [offersEnabled, setOffersEnabled] = useState(initial.offersEnabled);
  const [offersImageCurrent, setOffersImageCurrent] = useState(
    initial.offersImage ?? ""
  );
  const offersInputRef = useRef<HTMLInputElement>(null);
  const [offersPreview, setOffersPreview] = useState<string | null>(null);

  const offersPreviewSrc = offersPreview ?? offersImageCurrent;

  function selectOffersFile(file: File | null) {
    if (offersPreview) URL.revokeObjectURL(offersPreview);
    setOffersPreview(file ? URL.createObjectURL(file) : null);
    if (!file && offersInputRef.current) offersInputRef.current.value = "";
  }

  const [homeCategoriesCount, setHomeCategoriesCount] = useState<string>(
    initial.homeCategoriesCount === "all"
      ? "all"
      : String(initial.homeCategoriesCount)
  );

  // Maintenance toggle is password-gated: flipping the switch opens a
  // modal first; the switch only moves after the password verifies.
  const [pendingMaintenance, setPendingMaintenance] = useState<boolean | null>(
    null
  );
  const [maintenancePassword, setMaintenancePassword] = useState("");
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  function requestMaintenanceToggle(next: boolean) {
    setMaintenancePassword("");
    setVerifyError(null);
    setPendingMaintenance(next);
  }

  function closeMaintenanceModal() {
    setPendingMaintenance(null);
    setMaintenancePassword("");
    setVerifyError(null);
    setIsVerifying(false);
  }

  async function submitMaintenancePassword() {
    if (pendingMaintenance === null || isVerifying) return;
    setIsVerifying(true);
    setVerifyError(null);
    const result = await verifyOperationPasswordAction(
      "maintenance",
      maintenancePassword
    );
    if (result.status === "ok") {
      setMaintenanceMode(pendingMaintenance);
      closeMaintenanceModal();
      return;
    }
    setIsVerifying(false);
    if (result.status === "wrong") {
      setVerifyError("كلمة السر غير صحيحة");
    } else if (result.status === "not_set") {
      setVerifyError(
        "لم يتم ضبط كلمة السر بعد — أضفها في جدول admin_passwords في Supabase (purpose = maintenance)"
      );
    } else {
      setVerifyError(result.message);
    }
  }

  // After a successful save, re-sync with what the server stored so a
  // later save doesn't revert the images or re-upload the same files.
  useEffect(() => {
    if (state.status !== "success") return;
    setBannerImages(state.bannerImages ?? []);
    setPendingBanners((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    setOffersImageCurrent(state.offersImage ?? "");
    selectOffersFile(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.bannerImages, state.offersImage]);

  const fieldErrors = state.fieldErrors ?? {};

  function moveSection(index: number, direction: "up" | "down") {
    setHomeSections((current) => {
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= current.length) return current;
      const next = current.slice();
      const temp = next[index]!;
      next[index] = next[targetIndex]!;
      next[targetIndex] = temp;
      return next;
    });
  }

  function toggleSection(id: HomeSectionSetting["id"], enabled: boolean) {
    setHomeSections((current) =>
      current.map((s) => (s.id === id ? { ...s, enabled } : s))
    );
  }

  return (
    <>
      <form action={formAction} className="space-y-6" noValidate>
      <input
        suppressHydrationWarning
        type="hidden"
        name="maintenanceMode"
        value={String(maintenanceMode)}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="homeSections"
        value={JSON.stringify(homeSections)}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="bannerImagesCurrent"
        value={JSON.stringify(bannerImages)}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="offersEnabled"
        value={String(offersEnabled)}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="offersImageCurrent"
        value={offersImageCurrent}
      />
        <input
          suppressHydrationWarning
          type="file"
          id="bannerImagesFiles"
          ref={bannerInputRef}
          name="bannerImagesFiles"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          multiple
          className="hidden"
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            await addBannerFiles(files);
          }}
        />
        <input
          suppressHydrationWarning
          type="file"
          id="offersImageFile"
          ref={offersInputRef}
          name="offersImageFile"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0] ?? null;
            const compressed = file ? await compressImageFile(file) : null;
            if (compressed) {
              try {
                const dt = new DataTransfer();
                dt.items.add(compressed);
                if (offersInputRef.current) offersInputRef.current.files = dt.files;
              } catch {
                /* older browsers: the original file is submitted */
              }
            }
            selectOffersFile(compressed);
          }}
        />

      {state.status === "success" ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-success/25 bg-success/5 px-4 py-3 text-sm font-medium text-success">
          <CheckCircle2 className="size-4.5 shrink-0" aria-hidden />
          تم حفظ الإعدادات بنجاح
        </div>
      ) : null}

      {state.status === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
        >
          <AlertCircle className="size-4.5 shrink-0" aria-hidden />
          {state.message}
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Maintenance */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">وضع الصيانة</h2>
            <Switch
              checked={maintenanceMode}
              onChange={requestMaintenanceToggle}
              label="تفعيل وضع الصيانة"
              description="يقفل المتجر أمام الزوار ويظهر لهم صفحة صيانة — يمكنك أنت معاينة الموقع بشكل طبيعي"
            />
            <Textarea
              label="رسالة الصيانة"
              name="maintenanceMessage"
              value={maintenanceMessage}
              onChange={(e) => setMaintenanceMessage(e.target.value)}
              error={fieldErrors.maintenanceMessage}
              hint="تظهر للزوار في صفحة الصيانة"
            />
          </section>

          {/* Home sections */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">أقسام الصفحة الرئيسية</h2>
              <span className="text-xs text-muted">
                فعّل/أوقف الأقسام ورتّب ترتيب ظهورها
              </span>
            </div>

            <ul className="divide-y divide-line/70 rounded-lg border border-line">
              {homeSections.map((section, index) => (
                <li
                  key={section.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-surface text-xs font-bold text-muted">
                      {index + 1}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        section.enabled ? "text-ink" : "text-muted line-through"
                      )}
                    >
                      {HOME_SECTION_LABELS[section.id]}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => moveSection(index, "up")}
                      disabled={index === 0}
                      className="grid size-8 cursor-pointer place-items-center rounded-md border border-line bg-white text-muted transition-colors hover:text-ink disabled:opacity-30"
                      aria-label="تحريك القسم للأعلى"
                    >
                      <ChevronUp className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSection(index, "down")}
                      disabled={index === homeSections.length - 1}
                      className="grid size-8 cursor-pointer place-items-center rounded-md border border-line bg-white text-muted transition-colors hover:text-ink disabled:opacity-30"
                      aria-label="تحريك القسم للأسفل"
                    >
                      <ChevronDown className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={section.enabled}
                      onClick={() => toggleSection(section.id, !section.enabled)}
                      className={cn(
                        "relative h-6 w-10 shrink-0 cursor-pointer rounded-full border transition-colors",
                        section.enabled
                          ? "border-brand-ink bg-brand"
                          : "border-line bg-surface"
                      )}
                      aria-label={
                        section.enabled
                          ? `إخفاء قسم ${HOME_SECTION_LABELS[section.id]}`
                          : `إظهار قسم ${HOME_SECTION_LABELS[section.id]}`
                      }
                    >
                      <span
                        className={cn(
                          "absolute top-0.5 size-4.5 rounded-full transition-all",
                          section.enabled
                            ? "start-[calc(100%-1.25rem)] bg-white shadow-sm"
                            : "start-0.5 border border-line bg-white"
                        )}
                        aria-hidden
                      />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {fieldErrors.homeSections ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.homeSections}
              </p>
            ) : null}

            <Select
              label="عدد التصنيفات في قسم «التصنيفات»"
              name="homeCategoriesCount"
              options={HOME_CATEGORIES_OPTIONS}
              value={homeCategoriesCount}
              onChange={(e) => setHomeCategoriesCount(e.target.value)}
              error={fieldErrors.homeCategoriesCount}
              hint="الحد الأقصى لعدد بطاقات التصنيفات في الصفحة الرئيسية — «كل التصنيفات» يُظهر كل التصنيفات النشطة (بجانب بطاقة العروض)"
            />
          </section>

          {/* Homepage banner images */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">بانر الصفحة الرئيسية</h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                ارفع صور البانر اللي تظهر أعلى الصفحة الرئيسية بالعرض
                الكامل — لو فيه أكتر من صورة بتتقلب تلقائيًا. المقاس المناسب
                عريض (مثلاً 1600×600) — حتى 12 صورة.
              </p>
            </div>

            {bannerImages.length + pendingBanners.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {bannerImages.map((url, index) => (
                  <div
                    key={`${url}-${index}`}
                    className="relative aspect-[3/1] overflow-hidden rounded-lg border border-line bg-surface"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`صورة البانر ${index + 1}`}
                      className="size-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBannerImages((prev) =>
                          prev.filter((_, i) => i !== index)
                        )
                      }
                      className="absolute top-2 end-2 grid size-8 cursor-pointer place-items-center rounded-full border border-danger/30 bg-white/95 text-danger shadow-sm transition-colors hover:bg-danger/10"
                      aria-label={`حذف صورة البانر ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                {pendingBanners.map((item, index) => (
                  <div
                    key={`${item.preview}-${index}`}
                    className="relative aspect-[3/1] overflow-hidden rounded-lg border border-dashed border-brand-line bg-surface"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.preview}
                      alt={`صورة بانر جديدة ${index + 1}`}
                      className="size-full object-cover"
                    />
                    <span className="absolute top-2 start-2 rounded-md bg-brand px-2 py-0.5 text-[10px] font-bold text-ink">
                      جديدة
                    </span>
                    <button
                      type="button"
                      onClick={() => removePendingBanner(index)}
                      className="absolute top-2 end-2 grid size-8 cursor-pointer place-items-center rounded-full border border-danger/30 bg-white/95 text-danger shadow-sm transition-colors hover:bg-danger/10"
                      aria-label={`حذف صورة البانر الجديدة ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-6 text-center text-xs leading-6 text-muted">
                لا توجد صور بانر — أضف صورة أو أكثر وسيظهر البانر تلقائيًا في
                الصفحة الرئيسية.
              </p>
            )}

            <label
              htmlFor="bannerImagesFiles"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              <ImagePlus className="size-4" aria-hidden />
              إضافة صور للبانر
            </label>

            {fieldErrors.bannerImages ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.bannerImages}
              </p>
            ) : null}
          </section>

          {/* Offers card (categories section) */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">بطاقة «العروض»</h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                البطاقة الخضراء الثابتة بجانب التصنيفات في الصفحة الرئيسية —
                بتفتح على كل المنتجات اللي عليها خصم (تُحدَّد من صفحة المنتج
                عبر «السعر قبل الخصم»)
              </p>
            </div>

            <Switch
              checked={offersEnabled}
              onChange={setOffersEnabled}
              label="إظهار بطاقة العروض"
              description="عند الإخفاء يختفي قسم «العروض» من الصفحة الرئيسية"
            />

            <div className="flex flex-wrap items-start gap-4">
              <div className="relative aspect-[16/10] w-40 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                {offersPreviewSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={offersPreviewSrc}
                    alt="معاينة صورة بطاقة العروض"
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 grid place-items-center p-3 text-center text-xs leading-5 text-muted">
                    بدون صورة — ستُستخدم صورة أول منتج عليه خصم تلقائيًا
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="offersImageFile"
                  className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
                >
                  <ImagePlus className="size-4" aria-hidden />
                  {offersImageCurrent || offersPreview
                    ? "تغيير الصورة"
                    : "اختيار صورة"}
                </label>

                {offersImageCurrent || offersPreview ? (
                  <button
                    type="button"
                    onClick={() => {
                      selectOffersFile(null);
                      setOffersImageCurrent("");
                    }}
                    className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-danger/40 px-4 text-sm font-semibold text-danger transition-colors hover:bg-danger/5"
                  >
                    <Trash2 className="size-4" aria-hidden />
                    إزالة الصورة
                  </button>
                ) : null}

                <p className="max-w-52 text-xs leading-5 text-muted">
                  صورة مخصصة لبطاقة العروض — JPG / PNG / WebP / AVIF بحد أقصى
                  4MB
                </p>
              </div>
            </div>
          </section>

          {/* Meta Pixel */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">إعلانات ميتا (Meta Pixel)</h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                أدخل Meta Pixel ID لتتبّع مشاهدات المنتجات والسلة والطلبات
                على فيسبوك/إنستجرام. الأحداث تُرسل من المتصفح ومن الخادم
                (Conversions API) بنفس المعرّف لمنع التكرار.
              </p>
            </div>
            <Input
              label="Meta Pixel ID"
              name="metaPixelId"
              dir="ltr"
              className="text-left"
              inputMode="numeric"
              value={metaPixelId}
              onChange={(e) =>
                setMetaPixelId(e.target.value.replace(/\D/g, ""))
              }
              error={fieldErrors.metaPixelId}
              hint="أرقام فقط (10 إلى 20 رقمًا) — موجود في Meta Events Manager. اتركه فارغًا لإيقاف التتبّع."
              placeholder="123456789012345"
            />
          </section>

          {/* Contact info */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">بيانات التواصل</h2>
            <p className="-mt-2 text-xs text-muted">
              تظهر في الفوتر وصفحة الصيانة — اترك الحقل فارغًا لإخفائه
            </p>

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="رقم الهاتف"
                name="storePhone"
                dir="ltr"
                className="text-left"
                value={storePhone}
                onChange={(e) => setStorePhone(e.target.value)}
                error={fieldErrors.storePhone}
                placeholder="01012345678"
              />
              <Input
                label="رقم الواتساب"
                name="whatsapp"
                dir="ltr"
                className="text-left"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                error={fieldErrors.whatsapp}
                placeholder="201012345678"
                hint="بصيغة دولية بدون +"
              />
              <Input
                label="البريد الإلكتروني"
                name="storeEmail"
                type="email"
                dir="ltr"
                className="text-left"
                value={storeEmail}
                onChange={(e) => setStoreEmail(e.target.value)}
                error={fieldErrors.storeEmail}
                placeholder="info@bitora.com"
              />
              <div />
              <Input
                label="رابط فيسبوك"
                name="facebookUrl"
                dir="ltr"
                className="text-left"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                error={fieldErrors.facebookUrl}
                placeholder="https://facebook.com/..."
              />
              <Input
                label="رابط إنستجرام"
                name="instagramUrl"
                dir="ltr"
                className="text-left"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                error={fieldErrors.instagramUrl}
                placeholder="https://instagram.com/..."
              />
            </div>
          </section>
        </div>

        {/* Side column */}
        <aside className="space-y-6">
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">شريط الإعلان</h2>
            <Input
              label="نص الإعلان (اختياري)"
              name="announcement"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              error={fieldErrors.announcement}
              hint="شريط أخضر يظهر أعلى الموقع — اتركه فارغًا لإخفائه"
              placeholder="خصم 15% على منتجات مختارة لفترة محدودة"
            />
          </section>

          <section className="card-surface space-y-5 p-5 sm:p-6">
            <h2 className="font-bold">ملاحظة الشحن</h2>
            <Input
              label="نص معلومات الشحن"
              name="shippingNote"
              value={shippingNote}
              onChange={(e) => setShippingNote(e.target.value)}
              error={fieldErrors.shippingNote}
              hint="تظهر في الفوتر وصفحة المنتج"
            />
          </section>

          <section className="card-surface space-y-4 p-5 sm:p-6">
            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={isPending}
            >
              حفظ الإعدادات
            </Button>
            <p className="text-center text-xs leading-6 text-muted">
              التغييرات تُطبق على الموقع فورًا بعد الحفظ
            </p>
          </section>
        </aside>
      </div>

      </form>

      {/* Password gate for the maintenance switch — must live OUTSIDE
          the settings <form>: nested <form> elements are invalid HTML. */}
      <Modal
        open={pendingMaintenance !== null}
        onClose={closeMaintenanceModal}
        title={
          pendingMaintenance
            ? "تأكيد تفعيل وضع الصيانة"
            : "تأكيد إيقاف وضع الصيانة"
        }
        description={
          pendingMaintenance
            ? "سيتم إغلاق المتجر أمام الزوار بعد الحفظ — أدخل كلمة السر للمتابعة"
            : "سيتم إعادة فتح المتجر للزوار بعد الحفظ — أدخل كلمة السر للمتابعة"
        }
        className="max-w-sm"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitMaintenancePassword();
          }}
          className="space-y-4"
        >
          <Input
            label="كلمة السر"
            name="maintenancePassword"
            type="password"
            autoComplete="current-password"
            dir="ltr"
            className="text-left"
            value={maintenancePassword}
            onChange={(e) => setMaintenancePassword(e.target.value)}
            autoFocus
            required
          />
          {verifyError ? (
            <p
              role="alert"
              className="flex items-start gap-2 text-xs font-medium leading-6 text-danger"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {verifyError}
            </p>
          ) : null}
          <div className="flex gap-3 pt-1">
            <Button type="submit" className="flex-1" loading={isVerifying}>
              تأكيد
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={closeMaintenanceModal}
              disabled={isVerifying}
            >
              إلغاء
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
