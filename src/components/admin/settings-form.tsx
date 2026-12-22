"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Plus,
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
import { GOVERNORATES } from "@/lib/constants";
import { formatPrice } from "@/lib/format";
import {
  SHIPPING_MODES,
  SHIPPING_MODE_LABELS,
  type ShippingMode,
} from "@/lib/shipping";
import {
  HOME_SECTION_IDS,
  HOME_SECTION_LABELS,
  type BannerSlide,
  type HomeSectionSetting,
  type StoreSettings,
} from "@/lib/settings-shared";
import type { SettingsFormState } from "@/lib/checkout-types";
import { slugify } from "@/lib/slugify";
import {
  MAX_SUPPLIER_PLATFORMS,
  PLATFORM_LABEL_MAX_LENGTH,
  PLATFORM_VALUE_MAX_LENGTH,
  type SupplierPlatform,
} from "@/lib/platforms";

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

type ProductOption = { id: string; name: string; slug: string };
type BannerLinkMode = "none" | "product" | "custom";
type BannerDraft = { image: string; link: string; linkMode: BannerLinkMode };

function productLinkFor(slug: string): string {
  return `/products/${slug}`;
}

function isProductLink(link: string, productSlugs: Set<string>): boolean {
  if (!link.startsWith("/products/")) return false;
  const slug = link.slice("/products/".length).split(/[?#]/)[0] ?? "";
  return slug.length > 0 && productSlugs.has(slug);
}

function toBannerDraft(
  slide: BannerSlide,
  productSlugs: Set<string>
): BannerDraft {
  const link = slide.link ?? "";
  if (!link) return { image: slide.image, link: "", linkMode: "none" };
  return {
    image: slide.image,
    link,
    linkMode: isProductLink(link, productSlugs) ? "product" : "custom",
  };
}

function BannerLinkFields({
  linkMode,
  link,
  products,
  onModeChange,
  onLinkChange,
}: {
  linkMode: BannerLinkMode;
  link: string;
  products: ProductOption[];
  onModeChange: (mode: BannerLinkMode) => void;
  onLinkChange: (link: string) => void;
}) {
  const hasCurrentProduct = products.some(
    (product) => productLinkFor(product.slug) === link
  );

  return (
    <div className="space-y-1.5">
      <select
        aria-label="نوع رابط البانر"
        value={linkMode}
        onChange={(e) => onModeChange(e.target.value as BannerLinkMode)}
        className="input-base h-9 px-2.5 py-1.5 text-xs"
      >
        <option value="none">بدون رابط (صورة فقط)</option>
        <option value="product" disabled={products.length === 0}>
          فتح منتج من المتجر
        </option>
        <option value="custom">رابط مخصص</option>
      </select>

      {linkMode === "product" ? (
        <select
          aria-label="اختر المنتج المرتبط بالبانر"
          value={link}
          onChange={(e) => onLinkChange(e.target.value)}
          className="input-base h-9 px-2.5 py-1.5 text-xs"
        >
          {!hasCurrentProduct ? (
            <option value={link}>
              {link ? "منتج غير مدرج — اختر بديلًا" : "اختر المنتج"}
            </option>
          ) : null}
          {products.map((product) => (
            <option
              key={product.id}
              value={productLinkFor(product.slug)}
            >
              {product.name}
            </option>
          ))}
        </select>
      ) : linkMode === "custom" ? (
        <input
          type="text"
          dir="ltr"
          aria-label="رابط البانر المخصص"
          value={link}
          onChange={(e) => onLinkChange(e.target.value)}
          placeholder="/products أو https://..."
          className="input-base h-9 px-2.5 py-1.5 text-left text-xs"
        />
      ) : null}
    </div>
  );
}

export function SettingsForm({
  initial,
  products,
}: {
  initial: StoreSettings;
  products: ProductOption[];
}) {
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

  // Shipping settings
  const [shippingMode, setShippingMode] = useState<ShippingMode>(
    initial.shipping.mode
  );
  const [shippingFee, setShippingFee] = useState(
    String(initial.shipping.flatFee)
  );
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(
    String(initial.shipping.freeShippingThreshold)
  );
  // منصات التوريد (قابلة للإضافة/الحذف — تُستخدم في نموذج المنتج)
  const [platformRows, setPlatformRows] = useState<
    { key: string; value: string; label: string }[]
  >(() =>
    (initial.productPlatforms ?? []).map((platform, index) => ({
      key: `platform-${index}-${platform.value}`,
      value: platform.value,
      label: platform.label,
    }))
  );
  const [nextPlatformKey, setNextPlatformKey] = useState(
    () => (initial.productPlatforms?.length ?? 0) + 1
  );

  function addPlatformRow() {
    if (platformRows.length >= MAX_SUPPLIER_PLATFORMS) return;
    setPlatformRows((prev) => [
      ...prev,
      { key: `platform-${nextPlatformKey}`, value: "", label: "" },
    ]);
    setNextPlatformKey((key) => key + 1);
  }

  function updatePlatformRow(
    index: number,
    patch: Partial<{ value: string; label: string }>
  ) {
    setPlatformRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  }

  function removePlatformRow(index: number) {
    setPlatformRows((prev) => prev.filter((_, i) => i !== index));
  }

  const productPlatformsPayload: SupplierPlatform[] = platformRows
    .map((row) => {
      const label = row.label.trim();
      const value = slugify(row.value.trim() || label);
      return { value, label };
    })
    .filter((row) => row.value.length > 0 && row.label.length > 0);

  const [governorateFees, setGovernorateFees] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      GOVERNORATES.map((g) => [
        g,
        initial.shipping.governorateFees[g] !== undefined
          ? String(initial.shipping.governorateFees[g])
          : "",
      ])
    )
  );

  const [homeSections, setHomeSections] = useState<HomeSectionSetting[]>(
    initial.homeSections.length > 0
      ? initial.homeSections
      : HOME_SECTION_IDS.map((id) => ({ id, enabled: true }))
  );

  // بانر الصفحة الرئيسية (صور متعددة مع رابط اختياري لكل صورة)
  const productSlugs = new Set(products.map((product) => product.slug));
  const [bannerDrafts, setBannerDrafts] = useState<BannerDraft[]>(() =>
    (initial.bannerImages ?? []).map((slide) =>
      toBannerDraft(slide, productSlugs)
    )
  );
  const [pendingBanners, setPendingBanners] = useState<
    {
      file: File;
      preview: string;
      link: string;
      linkMode: BannerLinkMode;
    }[]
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
      link: "",
      linkMode: "none" as BannerLinkMode,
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

  function linkForMode(mode: BannerLinkMode, currentLink: string): string {
    if (mode === "none") return "";
    if (mode === "product") {
      const slug = isProductLink(currentLink, productSlugs)
        ? currentLink.slice("/products/".length).split(/[?#]/)[0]
        : products[0]?.slug;
      return slug ? productLinkFor(slug) : "";
    }
    // custom — keep a non-product link as a starting point
    return isProductLink(currentLink, productSlugs) ? "" : currentLink;
  }

  function updateBannerDraft(index: number, patch: Partial<BannerDraft>) {
    setBannerDrafts((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function changeBannerMode(index: number, mode: BannerLinkMode) {
    setBannerDrafts((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, linkMode: mode, link: linkForMode(mode, item.link) }
          : item
      )
    );
  }

  function updatePendingLink(
    index: number,
    patch: Partial<{ link: string; linkMode: BannerLinkMode }>
  ) {
    setPendingBanners((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function changePendingMode(index: number, mode: BannerLinkMode) {
    setPendingBanners((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, linkMode: mode, link: linkForMode(mode, item.link) }
          : item
      )
    );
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
    const slugs = new Set(products.map((product) => product.slug));
    setBannerDrafts(
      (state.bannerImages ?? []).map((slide) => toBannerDraft(slide, slugs))
    );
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

  // Only valid non-empty governorate fees are submitted as numbers.
  const governorateFeesPayload: Record<string, number> = {};
  for (const governorate of GOVERNORATES) {
    const raw = (governorateFees[governorate] ?? "").trim();
    if (!raw) continue;
    const fee = Number(raw);
    if (Number.isFinite(fee) && fee >= 0) {
      governorateFeesPayload[governorate] = fee;
    }
  }
  const parsedFlatFee = Number(shippingFee);
  const flatFeeLabel =
    Number.isFinite(parsedFlatFee) && parsedFlatFee >= 0
      ? formatPrice(parsedFlatFee)
      : formatPrice(0);

  function fillAllGovernorates() {
    setGovernorateFees((current) => {
      const next: Record<string, string> = { ...current };
      for (const governorate of GOVERNORATES) {
        next[governorate] = shippingFee;
      }
      return next;
    });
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
        name="productPlatforms"
        value={JSON.stringify(productPlatformsPayload)}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="bannerImagesCurrent"
        value={JSON.stringify(
          bannerDrafts.map((slide) => ({
            image: slide.image,
            link: slide.link.trim() || null,
          }))
        )}
      />
      <input
        suppressHydrationWarning
        type="hidden"
        name="pendingBannerLinks"
        value={JSON.stringify(
          pendingBanners.map((item) => item.link.trim() || null)
        )}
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

          {/* Shipping */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="font-bold">إعدادات الشحن</h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                اختر طريقة حساب الشحن: سعر موحد لكل الطلبات، أو سعر مختلف لكل
                محافظة، أو شحن مجاني تمامًا. يمكنك أيضًا إلغاء الشحن المجاني
                بالكامل. رسوم الشحن هنا هي التكلفة الفعلية للشحن — لو الشحن
                مجاني للعميل، بتتخصم من صافي الربح تلقائيًا.
              </p>
            </div>

            <Select
              label="طريقة حساب الشحن"
              name="shippingMode"
              value={shippingMode}
              onChange={(e) => setShippingMode(e.target.value as ShippingMode)}
              error={fieldErrors.shippingMode}
              options={SHIPPING_MODES.map((mode) => ({
                value: mode,
                label: SHIPPING_MODE_LABELS[mode],
              }))}
            />

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="رسوم الشحن الموحدة (ج.م)"
                name="shippingFee"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.5"
                dir="ltr"
                className="text-left"
                value={shippingFee}
                onChange={(e) => setShippingFee(e.target.value)}
                error={fieldErrors.shippingFee}
                hint={
                  shippingMode === "free"
                    ? "تُستخدم كتكلفة الشحن الفعلية وتُخصم من صافي الربح"
                    : shippingMode === "governorates"
                      ? "تُستخدم للمحافظات التي لم تُحدد لها رسوم"
                      : "تُطبّق على كل الطلبات"
                }
              />
              <Input
                label="حد الشحن المجاني (ج.م)"
                name="freeShippingThreshold"
                type="number"
                inputMode="decimal"
                min={0}
                step="10"
                dir="ltr"
                className="text-left"
                value={freeShippingThreshold}
                onChange={(e) => setFreeShippingThreshold(e.target.value)}
                error={fieldErrors.freeShippingThreshold}
                hint="اكتب 0 لتعطيل الشحن المجاني تمامًا"
              />
            </div>

            {shippingMode === "governorates" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    رسوم الشحن لكل محافظة (ج.م)
                  </h3>
                  <button
                    type="button"
                    onClick={fillAllGovernorates}
                    className="cursor-pointer rounded-md border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand-line hover:bg-brand-soft"
                  >
                    ملء الكل بالرسوم الموحدة ({flatFeeLabel})
                  </button>
                </div>
                <p className="text-xs leading-6 text-muted">
                  اكتب رسوم كل محافظة — أي محافظة تُترك فارغة تُحسب عليها
                  الرسوم الموحدة ({flatFeeLabel}).
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {GOVERNORATES.map((governorate) => (
                    <label
                      key={governorate}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2"
                    >
                      <span className="truncate text-sm font-medium">
                        {governorate}
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.5"
                        dir="ltr"
                        aria-label={`رسوم الشحن لمحافظة ${governorate}`}
                        placeholder={shippingFee || "0"}
                        value={governorateFees[governorate] ?? ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          setGovernorateFees((current) => ({
                            ...current,
                            [governorate]: value,
                          }));
                        }}
                        className="h-9 w-24 shrink-0 rounded-md border border-line bg-white px-2 text-left text-sm font-semibold outline-none transition-colors focus:border-brand-ink focus:ring-2 focus:ring-brand/30"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            <input
              suppressHydrationWarning
              type="hidden"
              name="governorateFees"
              value={JSON.stringify(governorateFeesPayload)}
            />
          </section>

          {/* Supplier platforms */}
          <section className="card-surface space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold">منصات التوريد</h2>
                <p className="mt-1 text-xs leading-6 text-muted">
                  المنصات المتاحة في حقل «منصة التوريد» عند إضافة أو تعديل
                  منتج. أضف منصاتك أو عدّل أسماءها — تاجر وصفقة موجودتان
                  افتراضيًا. تغيير معرّف منصة مستخدمة في منتجات قديمة يجعل
                  المنتجات تحتفظ بالمعرّف القديم.
                </p>
              </div>
              <button
                type="button"
                onClick={addPlatformRow}
                disabled={platformRows.length >= MAX_SUPPLIER_PLATFORMS}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink transition-colors hover:border-brand-line hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="size-4" aria-hidden />
                إضافة منصة
              </button>
            </div>

            {platformRows.length > 0 ? (
              <div className="space-y-2.5">
                {platformRows.map((row, index) => (
                  <div
                    key={row.key}
                    className="grid items-end gap-2.5 rounded-lg border border-line bg-surface p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor={`platform-label-${row.key}`}
                        className="block text-xs font-medium text-ink"
                      >
                        اسم المنصة
                      </label>
                      <input
                        id={`platform-label-${row.key}`}
                        type="text"
                        value={row.label}
                        maxLength={PLATFORM_LABEL_MAX_LENGTH}
                        onChange={(e) =>
                          updatePlatformRow(index, { label: e.target.value })
                        }
                        placeholder="مثل: نون، أمازون، علي إكسبرس"
                        className="input-base h-9 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`platform-value-${row.key}`}
                        className="block text-xs font-medium text-ink"
                      >
                        المعرّف (اختياري)
                      </label>
                      <input
                        id={`platform-value-${row.key}`}
                        type="text"
                        dir="ltr"
                        value={row.value}
                        maxLength={PLATFORM_VALUE_MAX_LENGTH}
                        onChange={(e) =>
                          updatePlatformRow(index, { value: e.target.value })
                        }
                        placeholder="يُنشأ تلقائيًا من الاسم"
                        className="input-base h-9 px-2.5 py-1.5 text-left text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removePlatformRow(index)}
                      className="grid size-9 cursor-pointer place-items-center rounded-lg border border-danger/30 bg-white text-danger transition-colors hover:bg-danger/10"
                      aria-label={`حذف منصة ${row.label || index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-4 text-center text-xs leading-6 text-muted">
                لا توجد منصات — أضف منصة واحدة على الأقل.
              </p>
            )}

            {fieldErrors.productPlatforms ? (
              <p role="alert" className="text-xs font-medium text-danger">
                {fieldErrors.productPlatforms}
              </p>
            ) : null}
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
                عريض (مثلاً 1600×600) — حتى 12 صورة. لكل صورة تقدر تربط
                منتجًا من المتجر أو رابطًا مخصصًا (اضغط على الصورة يفتح الرابط).
              </p>
            </div>

            {bannerDrafts.length + pendingBanners.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {bannerDrafts.map((slide, index) => (
                  <div
                    key={`${slide.image}-${index}`}
                    className="space-y-2 rounded-xl border border-line bg-surface p-2.5"
                  >
                    <div className="relative aspect-[3/1] overflow-hidden rounded-lg border border-line bg-surface">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={slide.image}
                        alt={`صورة البانر ${index + 1}`}
                        className="size-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setBannerDrafts((prev) =>
                            prev.filter((_, i) => i !== index)
                          )
                        }
                        className="absolute top-2 end-2 grid size-8 cursor-pointer place-items-center rounded-full border border-danger/30 bg-white/95 text-danger shadow-sm transition-colors hover:bg-danger/10"
                        aria-label={`حذف صورة البانر ${index + 1}`}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                    <BannerLinkFields
                      linkMode={slide.linkMode}
                      link={slide.link}
                      products={products}
                      onModeChange={(mode) =>
                        changeBannerMode(index, mode)
                      }
                      onLinkChange={(link) =>
                        updateBannerDraft(index, { link })
                      }
                    />
                  </div>
                ))}
                {pendingBanners.map((item, index) => (
                  <div
                    key={`${item.preview}-${index}`}
                    className="space-y-2 rounded-xl border border-dashed border-brand-line bg-surface p-2.5"
                  >
                    <div className="relative aspect-[3/1] overflow-hidden rounded-lg border border-dashed border-brand-line bg-surface">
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
                    <BannerLinkFields
                      linkMode={item.linkMode}
                      link={item.link}
                      products={products}
                      onModeChange={(mode) =>
                        changePendingMode(index, mode)
                      }
                      onLinkChange={(link) =>
                        updatePendingLink(index, { link })
                      }
                    />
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
