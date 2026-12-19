"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  clearSafkaKeyAction,
  rotateSafkaWebhookSecretAction,
  saveSafkaKeyAction,
  testSafkaConnectionAction,
} from "@/actions/admin/safka";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SafkaWebhookUrls = {
  productHook: string;
  orderHook: string;
  callbackAPI: string;
  redirectUrl: string;
};

function CopyField({
  label,
  value,
  hint,
  mono = true,
}: {
  label: string;
  value: string;
  hint?: string;
  mono?: boolean;
}) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast({ variant: "success", title: "تم النسخ" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ variant: "error", title: "تعذر النسخ — انسخ الرابط يدويًا" });
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-ink/80">{label}</label>
        {hint ? <span className="text-[11px] text-muted">{hint}</span> : null}
      </div>
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          value={value}
          dir="ltr"
          onFocus={(e) => e.currentTarget.select()}
          className={cn(
            "input-base h-10 min-w-0 flex-1 bg-surface/60 text-left text-xs",
            mono && "font-mono"
          )}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-10 shrink-0"
          onClick={() => void handleCopy()}
        >
          {copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          نسخ
        </Button>
      </div>
    </div>
  );
}

export function SafkaConnection({
  hasKey,
  apiKeyTail,
  keyName,
  connectedAt,
  lastVerifiedAt,
  webhookSecret,
  urls,
  connectUrl,
}: {
  hasKey: boolean;
  apiKeyTail: string | null;
  keyName: string | null;
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  webhookSecret: string;
  urls: SafkaWebhookUrls;
  connectUrl: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [lastTest, setLastTest] = useState<string | null>(null);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function handleSave() {
    if (!apiKey.trim()) {
      toast({ variant: "error", title: "الصق مفتاح API الخاص بصفقة أولًا" });
      return;
    }
    setBusy("save");
    const result = await saveSafkaKeyAction(apiKey);
    setBusy(null);
    if (result.ok) {
      setApiKey("");
      setShowKey(false);
      toast({ variant: "success", title: result.message ?? "تم حفظ المفتاح" });
      refresh();
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleTest() {
    setBusy("test");
    const result = await testSafkaConnectionAction(apiKey.trim() || undefined);
    setBusy(null);
    if (result.ok) {
      setLastTest(result.message);
      toast({
        variant: "success",
        title: result.message,
        description: result.sampleName ? `مثال: ${result.sampleName}` : undefined,
      });
      refresh();
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleClear() {
    setBusy("clear");
    const result = await clearSafkaKeyAction();
    setBusy(null);
    setConfirmClear(false);
    if (result.ok) {
      toast({ variant: "success", title: result.message ?? "تم الحذف" });
      refresh();
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleRotate() {
    setBusy("rotate");
    const result = await rotateSafkaWebhookSecretAction();
    setBusy(null);
    setConfirmRotate(false);
    if (result.ok) {
      toast({ variant: "success", title: result.message ?? "تم التجديد" });
      refresh();
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  return (
    <section className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
            <PlugZap className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-bold">الاتصال بصفقة (Safka Public API)</h2>
            <p className="mt-1 text-xs leading-6 text-muted">
              مفتاح API يُخزَّن في جدول إداري محمي بـ RLS (مش في جدول الإعدادات
              العام). إنشاء الطلبات على صفقة يدوي — الربط هنا للكتالوج
              والطلبات الواردة.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasKey ? (
            <Badge variant="success">
              <Check className="size-3.5" aria-hidden />
              مفتاح محفوظ
            </Badge>
          ) : (
            <Badge variant="warning">غير متصل</Badge>
          )}
          {connectedAt ? (
            <Badge variant="brand">
              <ShieldCheck className="size-3.5" aria-hidden />
              اتصال تلقائي
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        {/* Connect flow */}
        <div className="rounded-xl border border-brand-line/70 bg-brand-soft/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold">الطريقة الأوتوماتيكية (موصى بها)</p>
              <p className="mt-1 text-xs leading-6 text-muted">
                اضغط الزر، سجّل الدخول لحساب صفقة ثم اضغط Allow. صفقة هترسل
                المفتاح تلقائيًا إلى رابط الـ callback بالأسفل.
              </p>
            </div>
            <a
              href={connectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              <Link2 className="size-4" aria-hidden />
              الاتصال بصفقة
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
          {connectedAt ? (
            <p className="mt-3 text-[11px] text-muted">
              آخر اتصال تلقائي: {formatDateTime(connectedAt)}
              {keyName ? ` · اسم المفتاح: ${keyName}` : ""}
            </p>
          ) : null}
        </div>

        {/* API key */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-brand-ink" aria-hidden />
            <h3 className="text-sm font-bold">مفتاح API</h3>
          </div>

          {hasKey ? (
            <p className="text-xs text-muted">
              المفتاح الحالي محفوظ ومخفي (ينتهي بـ{" "}
              <span className="font-mono" dir="ltr">
                {apiKeyTail ?? "••••"}
              </span>
              ). الصق مفتاحًا جديدًا لاستبداله.
            </p>
          ) : (
            <p className="text-xs leading-6 text-muted">
              تقدر تلصق المفتاح يدويًا من صفقة (Settings → API Keys) أو تستخدم
              زر الاتصال بالأعلى.
            </p>
          )}

          <div className="flex flex-wrap items-start gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Input
                label="مفتاح API"
                name="safkaApiKey"
                dir="ltr"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={hasKey ? "spk_••••••••••••" : "spk_..."}
                autoComplete="off"
                className="pe-11 text-left font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute end-2 top-[34px] grid size-8 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink"
                aria-label={showKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
              >
                {showKey ? (
                  <EyeOff className="size-4" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-[25px]">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                loading={busy === "save"}
                disabled={!apiKey.trim() || busy !== null}
              >
                حفظ المفتاح
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleTest()}
                loading={busy === "test"}
                disabled={busy !== null || (!apiKey.trim() && !hasKey)}
              >
                اختبار الاتصال
              </Button>
              {hasKey ? (
                <Button
                  type="button"
                  variant="outline-danger"
                  size="sm"
                  onClick={() => setConfirmClear(true)}
                  disabled={busy !== null}
                >
                  <Trash2 className="size-4" aria-hidden />
                  حذف المفتاح
                </Button>
              ) : null}
            </div>
          </div>

          {lastTest ? (
            <p className="rounded-lg border border-success/25 bg-success/5 px-3 py-2 text-xs font-medium text-success">
              {lastTest}
            </p>
          ) : null}

          {lastVerifiedAt ? (
            <p className="text-[11px] text-muted">
              آخر اختبار ناجح: {formatDateTime(lastVerifiedAt)}
            </p>
          ) : null}
        </div>

        {/* Webhook URLs */}
        <div className="space-y-3 border-t border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">روابط الويبهوك (Hooks)</h3>
              <p className="mt-1 text-xs leading-6 text-muted">
                لو ربطت المفتاح يدويًا، الصق الروابط دي في إعدادات الـ API Key
                على صفقة (productHook / orderHook / callbackAPI). كل رابط فيه
                الكود السري الخاص بالمتجر.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setConfirmRotate(true)}
              disabled={busy !== null}
            >
              <RefreshCw className="size-4" aria-hidden />
              تجديد الكود السري
            </Button>
          </div>

          <div className="grid gap-3">
            <CopyField
              label="productHook — لما تضيف منتج من صفقة"
              value={urls.productHook}
              hint="POST"
            />
            <CopyField
              label="orderHook — عند تغيّر حالة طلب"
              value={urls.orderHook}
              hint="POST"
            />
            <CopyField
              label="callbackAPI — استلام المفتاح تلقائيًا"
              value={urls.callbackAPI}
              hint="POST"
            />
            <CopyField
              label="redirectUrl — صفحة الرجوع بعد السماح"
              value={urls.redirectUrl}
              hint="GET"
            />
            <CopyField
              label="الكود السري (webhook secret)"
              value={webhookSecret}
              hint="سرّي"
            />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => void handleClear()}
        title="حذف مفتاح API؟"
        description="هيتوقف استيراد المنتجات وتحديثها من صفقة، وهتوقف استجابة الطلبات الجديدة من صفقة. الروابط والكود السري هيفضلوا زي ما هما."
        confirmLabel="حذف المفتاح"
        loading={busy === "clear"}
      />

      <ConfirmDialog
        open={confirmRotate}
        onClose={() => setConfirmRotate(false)}
        onConfirm={() => void handleRotate()}
        title="تجديد الكود السري؟"
        description="الروابط القديمة هتبطل فورًا — لازم تحدّث productHook وorderHook وcallbackAPI في صفقة بالروابط الجديدة."
        confirmLabel="تجديد الكود"
        loading={busy === "rotate"}
      />
    </section>
  );
}
