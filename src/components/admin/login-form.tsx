"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminLoginAction } from "@/actions/admin/auth";
import type { AdminLoginState } from "@/lib/checkout-types";

const INITIAL_STATE: AdminLoginState = {};

export function AdminLoginForm() {
  const [state, formAction, isPending] = useActionState(
    adminLoginAction,
    INITIAL_STATE
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form
      action={formAction}
      className="card-surface space-y-5 p-6 sm:p-8"
      noValidate
    >
      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {state.error}
        </div>
      ) : null}

      <Input
        label="البريد الإلكتروني"
        name="email"
        type="email"
        dir="ltr"
        className="text-left"
        required
        autoComplete="email"
        placeholder="admin@baltoscrub.com"
      />

      <div className="relative">
        <Input
          label="كلمة المرور"
          name="password"
          type={showPassword ? "text" : "password"}
          dir="ltr"
          className="pe-11 text-left"
          required
          autoComplete="current-password"
          placeholder="••••••••"
        />
        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          className="absolute end-3 top-9.5 cursor-pointer text-muted transition-colors hover:text-ink"
          aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
        >
          {showPassword ? (
            <EyeOff className="size-4.5" aria-hidden />
          ) : (
            <Eye className="size-4.5" aria-hidden />
          )}
        </button>
      </div>

      <Button type="submit" className="w-full" size="lg" loading={isPending}>
        تسجيل الدخول
      </Button>
    </form>
  );
}
