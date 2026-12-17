"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";

type ToastItem = {
  id: number;
  variant: ToastVariant;
  title: string;
  description?: string;
};

type ToastContextValue = {
  toast: (input: {
    variant: ToastVariant;
    title: string;
    description?: string;
  }) => void;
};

// Safe no-op fallback: a component using useToast can still be evaluated
// during server rendering / recovery even if the client provider subtree
// is not mounted yet. The real provider (root layout) supplies `toast`.
const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success: "border-success/30 text-ink",
  error: "border-danger/30 text-ink",
  info: "border-line text-ink",
};

const VARIANT_ICONS: Record<ToastVariant, ReactNode> = {
  success: <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />,
  error: <XCircle className="size-5 shrink-0 text-danger" aria-hidden />,
  info: <Info className="size-5 shrink-0 text-brand-ink" aria-hidden />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback<ToastContextValue["toast"]>(
    ({ variant, title, description }) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((current) => [...current, { id, variant, title, description }]);
      setTimeout(() => {
        setToasts((current) => current.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:start-6 sm:max-w-sm"
        role="region"
        aria-label="التنبيهات"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-4 shadow-card-hover",
              VARIANT_STYLES[t.variant]
            )}
          >
            {VARIANT_ICONS[t.variant]}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-6">{t.title}</p>
              {t.description ? (
                <p className="mt-0.5 text-xs leading-5 text-muted">
                  {t.description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="rounded-md p-1 text-muted transition-colors hover:text-ink"
              aria-label="إغلاق التنبيه"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
