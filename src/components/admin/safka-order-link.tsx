"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Lock,
  Pencil,
  Play,
  Save,
  Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import {
  claimSafkaOrderRegistrationAction,
  heartbeatSafkaOrderRegistrationAction,
  linkSafkaOrderAction,
  releaseSafkaOrderRegistrationAction,
  unlinkSafkaOrderRegistrationAction,
} from "@/actions/admin/safka";
import {
  ORDER_REGISTRATION_HEARTBEAT_MS,
  ORDER_REGISTRATION_POLL_MS,
} from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import {
  ORDER_REGISTRATION_PHASE_LABELS,
  type OrderRegistrationPhase,
  type OrderRegistrationState,
} from "@/lib/safka/registration";
import type { SafkaRejectionReasonInfo } from "@/lib/db/types";

const PHASE_BADGE_VARIANT: Record<
  OrderRegistrationPhase,
  "neutral" | "warning" | "info" | "success"
> = {
  unregistered: "neutral",
  registering: "warning",
  editing: "info",
  registered: "success",
};

type BusyAction = "claim" | "edit" | "release" | "save" | "clear";

export function SafkaOrderLink({
  orderId,
  initialState,
  safkaStatus,
  safkaStatusAr,
  safkaStatusUpdatedAt,
  rejectionReason,
}: {
  orderId: string;
  initialState: OrderRegistrationState;
  safkaStatus: string | null;
  safkaStatusAr: string | null;
  safkaStatusUpdatedAt: string | null;
  rejectionReason: SafkaRejectionReasonInfo | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();

  const [state, setState] = useState<OrderRegistrationState>(initialState);
  const stateRef = useRef(initialState);
  const [serial, setSerial] = useState(initialState.serialNumber ?? "");
  const [busy, setBusy] = useState<BusyAction | null>(null);

  const applyState = useCallback(
    (next: OrderRegistrationState) => {
      const previous = stateRef.current;
      stateRef.current = next;
      setState(next);
      if (
        previous.phase !== next.phase ||
        previous.serialNumber !== next.serialNumber
      ) {
        startTransition(() => router.refresh());
      }
    },
    [router, startTransition]
  );

  // Keep our local state fresh while the page is open. Polling every
  // ~1.5s (skipped while the tab is hidden) makes another admin's
  // claim/completion appear here without a manual refresh.
  useEffect(() => {
    let cancelled = false;

    async function poll() {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch(
          `/api/admin/orders/${orderId}/registration`,
          { cache: "no-store" }
        );
        if (!res.ok) return; // 401 / offline — stay silent
        const data = (await res.json()) as {
          state?: OrderRegistrationState;
        };
        if (cancelled || !data.state) return;
        const previous = stateRef.current;
        const next = data.state;
        const changed =
          previous.phase !== next.phase ||
          previous.serialNumber !== next.serialNumber ||
          previous.claim?.isMine !== next.claim?.isMine ||
          previous.claim?.email !== next.claim?.email ||
          previous.claim?.expiresAt !== next.claim?.expiresAt ||
          previous.claim?.startedAt !== next.claim?.startedAt ||
          previous.registered?.byEmail !== next.registered?.byEmail ||
          previous.registered?.at !== next.registered?.at;
        if (changed) applyState(next);
      } catch {
        /* offline — try again next tick */
      }
    }

    void poll();
    const interval = setInterval(poll, ORDER_REGISTRATION_POLL_MS);
    const onVisibilityChange = () => {
      if (!document.hidden) void poll();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [orderId, applyState]);

  const ownsActiveClaim = Boolean(
    state.claim?.isMine &&
      (state.phase === "registering" || state.phase === "editing")
  );

  // Renew our lease while we hold the order (prevents expiry while typing;
  // if the tab closes, the lock expires automatically after ~2 minutes).
  useEffect(() => {
    if (!ownsActiveClaim) return;
    void heartbeatSafkaOrderRegistrationAction(orderId);
    const interval = setInterval(() => {
      void heartbeatSafkaOrderRegistrationAction(orderId);
    }, ORDER_REGISTRATION_HEARTBEAT_MS);
    return () => clearInterval(interval);
  }, [orderId, ownsActiveClaim]);

  // Populate the serial input only when we enter our own registering/edit
  // phase — polling updates must never overwrite what the admin is typing.
  useEffect(() => {
    if (
      state.claim?.isMine &&
      (state.phase === "registering" || state.phase === "editing")
    ) {
      setSerial(state.serialNumber ?? "");
    }
  }, [state.phase, state.claim?.isMine, state.serialNumber]);

  async function handleClaim(allowRegistered: boolean) {
    setBusy(allowRegistered ? "edit" : "claim");
    const res = await claimSafkaOrderRegistrationAction(orderId, {
      allowRegistered,
    });
    setBusy(null);
    if (res.state) applyState(res.state);
    if (res.ok) {
      toast({
        variant: "success",
        title: res.message ?? "تم بدء التسجيل",
      });
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  async function handleRelease() {
    setBusy("release");
    const res = await releaseSafkaOrderRegistrationAction(orderId);
    setBusy(null);
    if (res.state) applyState(res.state);
    if (res.ok) {
      toast({
        variant: "success",
        title: res.message ?? "تم إلغاء التسجيل",
      });
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  async function handleSave(nextSerial: string) {
    setBusy("save");
    const res = await linkSafkaOrderAction(orderId, nextSerial);
    setBusy(null);
    if (res.state) applyState(res.state);
    if (res.ok) {
      toast({
        variant: "success",
        title: res.message ?? "تم الحفظ",
      });
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  async function handleUnlink() {
    setBusy("clear");
    const res = await unlinkSafkaOrderRegistrationAction(orderId);
    setBusy(null);
    if (res.state) applyState(res.state);
    if (res.ok) {
      toast({
        variant: "success",
        title: res.message ?? "تم إلغاء الربط",
      });
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  const isMine = state.claim?.isMine === true;
  const busyNow = busy !== null;
  const isEditing = state.phase === "editing";
  const canEditSerial =
    isMine && (state.phase === "registering" || state.phase === "editing");
  const lockedByOther =
    (state.phase === "registering" || state.phase === "editing") && !isMine;
  const savedSerial = state.serialNumber ?? "";
  const dirty = serial.trim() !== savedSerial.trim();

  return (
    <div className="space-y-4">
      {safkaStatus || safkaStatusAr ? (
        <div className="rounded-xl border border-line bg-surface/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted">
              آخر حالة من صفقة
            </span>
            <Badge variant="info">{safkaStatusAr || safkaStatus}</Badge>
          </div>
          {safkaStatus ? (
            <p className="mt-1.5 font-mono text-[11px] text-muted" dir="ltr">
              {safkaStatus}
            </p>
          ) : null}
          {safkaStatusUpdatedAt ? (
            <p className="mt-1 text-[11px] text-muted">
              آخر تحديث: {formatDateTime(safkaStatusUpdatedAt)}
            </p>
          ) : null}
          {rejectionReason &&
          (rejectionReason.label_ar || rejectionReason.note) ? (
            <div className="mt-2.5 rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-xs leading-6 text-danger">
              <p className="font-bold">
                {rejectionReason.type === "return"
                  ? "سبب الاسترجاع"
                  : "سبب الإلغاء"}
                : {rejectionReason.label_ar || rejectionReason.key}
              </p>
              {rejectionReason.note ? (
                <p className="mt-0.5 text-danger/90">{rejectionReason.note}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Registration lock status */}
      <div className="rounded-xl border border-line bg-surface/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted">
            حالة التسجيل على صفقة
          </span>
          <Badge variant={PHASE_BADGE_VARIANT[state.phase]}>
            {ORDER_REGISTRATION_PHASE_LABELS[state.phase]}
          </Badge>
        </div>

        {state.phase === "unregistered" ? (
          <p className="mt-2 text-xs leading-6 text-muted">
            الطلب لسه متسجلش على صفقة. ابدأ التسجيل عشان الطلب يتحجز
            لحسابك، وأي حساب تاني يفتح نفس الطلب يشوف إنه «جاري التسجيل».
          </p>
        ) : null}

        {lockedByOther ? (
          <div className="mt-2.5 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs leading-6 text-warning">
            <p className="flex items-center gap-1.5 font-bold">
              <Lock className="size-3.5 shrink-0" aria-hidden />
              {isEditing ? "جاري تعديل الربط" : "جاري التسجيل"} بواسطة{" "}
              <span dir="ltr">{state.claim?.email || "حساب آخر"}</span>
            </p>
            {state.claim?.startedAt ? (
              <p className="mt-0.5 text-[11px] text-muted">
                بدأ من: {formatDateTime(state.claim.startedAt)}
              </p>
            ) : null}
            {isEditing && state.serialNumber ? (
              <p className="mt-1 text-[11px] text-ink/80">
                رقم صفقة الحالي:{" "}
                <span className="font-mono" dir="ltr">
                  {state.serialNumber}
                </span>
              </p>
            ) : null}
            <p className="mt-1 text-ink/80">
              متسجلش الطلب تاني على صفقة — الصفحة دي هتتحدث تلقائيًا أول ما
              التسجيل يخلص.
            </p>
          </div>
        ) : null}

        {canEditSerial ? (
          <div className="mt-2.5 rounded-lg border border-info/30 bg-info/5 px-3 py-2 text-xs leading-6 text-info">
            <p className="font-bold">
              {isEditing
                ? "جاري تعديل الربط بواسطة حسابك"
                : "جاري التسجيل بواسطة حسابك"}
            </p>
            <p className="mt-0.5 text-ink/80">
              {isEditing
                ? "عدّل رقم طلب صفقة لو متاح أو احفظ بدون رقم — التعديل محجوز لحسابك مؤقتًا."
                : "كمّل إدخال الطلب على موقع صفقة ثم اضغط «تأكيد التسجيل». رقم الطلب (sk-...) اختياري — لو مش متاح عندك سيب الحقل فاضي."}
            </p>
          </div>
        ) : null}

        {state.phase === "registered" ? (
          <div className="mt-2.5 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-xs leading-6 text-success">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              تم التسجيل على صفقة
            </p>
            {state.serialNumber ? (
              <p className="mt-1 text-ink/80">
                رقم الطلب:{" "}
                <span className="font-mono font-semibold" dir="ltr">
                  {state.serialNumber}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-ink/80">
                تم التسجيل بدون رقم طلب صفقة — يمكن إضافة الرقم لاحقًا من
                «إضافة رقم صفقة».
              </p>
            )}
            {state.registered?.byEmail ? (
              <p className="mt-0.5 text-[11px] text-muted">
                بواسطة: <span dir="ltr">{state.registered.byEmail}</span>
              </p>
            ) : null}
            {state.registered?.at ? (
              <p className="mt-0.5 text-[11px] text-muted">
                وقت التسجيل: {formatDateTime(state.registered.at)}
              </p>
            ) : null}
            <p className="mt-1 text-ink/75">
              الطلب متسجل بالفعل — مش هيتدخل تاني على صفقة.
            </p>
          </div>
        ) : null}
      </div>

      {state.phase === "unregistered" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => void handleClaim(false)}
            loading={busy === "claim"}
            disabled={busyNow}
          >
            <Play className="size-4" aria-hidden />
            بدء التسجيل
          </Button>
          <a
            href="https://aff.safka-eg.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-brand-ink hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            فتح صفقة
          </a>
        </div>
      ) : null}

      {canEditSerial ? (
        <div className="space-y-2">
          <Input
            label="رقم طلب صفقة (serial_number) — اختياري"
            name="safkaSerialNumber"
            dir="ltr"
            value={serial}
            onChange={(e) => setSerial(e.target.value)}
            placeholder="sk-... (اختياري)"
            autoComplete="off"
            disabled={busyNow}
            className="text-left font-mono"
            hint="رقم الطلب اختياري — تقدر تأكد التسجيل من غير ما تكتبه. لو عندك الرقم الصقه وهيبقى جاهز لمطابقة الويبهوك."
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => void handleSave(serial)}
              loading={busy === "save"}
              disabled={busyNow || (isEditing && !dirty)}
            >
              <Save className="size-4" aria-hidden />
              {isEditing ? "حفظ التعديل" : "تأكيد التسجيل"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busy === "release"}
              disabled={busyNow}
              onClick={() => void handleRelease()}
            >
              {isEditing ? "إلغاء التعديل" : "إلغاء التسجيل"}
            </Button>
            {isEditing ? (
              <Button
                type="button"
                variant="outline-danger"
                size="sm"
                loading={busy === "clear"}
                disabled={busyNow}
                onClick={() => void handleUnlink()}
              >
                <Unlink className="size-4" aria-hidden />
                {savedSerial ? "إلغاء الربط" : "إلغاء التسجيل نهائيًا"}
              </Button>
            ) : null}
            <a
              href="https://aff.safka-eg.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-brand-ink hover:underline"
            >
              <ExternalLink className="size-3.5" aria-hidden />
              فتح صفقة
            </a>
          </div>
        </div>
      ) : null}

      {state.phase === "registered" ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleClaim(true)}
            loading={busy === "edit"}
            disabled={busyNow}
          >
            <Pencil className="size-4" aria-hidden />
            {state.serialNumber ? "تعديل رقم صفقة" : "إضافة رقم صفقة"}
          </Button>
          <a
            href="https://aff.safka-eg.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-brand-ink hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            فتح صفقة
          </a>
        </div>
      ) : null}

      {lockedByOther ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            الحالة بتتحدث تلقائيًا بين الحسابات المفتوحة.
          </span>
          <a
            href="https://aff.safka-eg.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-brand-ink hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            فتح صفقة
          </a>
        </div>
      ) : null}

      <p className="flex items-start gap-1.5 text-[11px] leading-5 text-muted">
        <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        رقم طلب صفقة اختياري — حفظه كفاية لمطابقة الويبهوك، ومش لازم تدخل رقم
        صفقة الداخلي. القفل بيتجدد تلقائيًا طول ما الصفحة مفتوحة.
      </p>
    </div>
  );
}
