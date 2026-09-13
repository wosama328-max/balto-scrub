import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

type FieldBaseProps = {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
};

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
}: FieldBaseProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-ink"
      >
        {label}
        {required ? (
          <span className="ms-1 text-danger" aria-hidden>
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, required, id, className, ...props }, ref) => {
    const inputId = id ?? props.name;
    return (
      <Field
        label={label}
        htmlFor={inputId ?? ""}
        error={error}
        hint={hint}
        required={required}
      >
        <input
          ref={ref}
          id={inputId}
          // Browser extensions (e.g. RTL helpers) inject attributes like
          // data-rtl-listener on inputs before hydration — suppress the
          // harmless attribute-mismatch warning.
          suppressHydrationWarning
          className={cn("input-base", error && "border-danger/60", className)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          {...props}
        />
      </Field>
    );
  }
);
Input.displayName = "Input";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
  hint?: string;
};

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, hint, required, id, className, ...props }, ref) => {
    const inputId = id ?? props.name;
    return (
      <Field
        label={label}
        htmlFor={inputId ?? ""}
        error={error}
        hint={hint}
        required={required}
      >
        <textarea
          ref={ref}
          id={inputId}
          suppressHydrationWarning
          className={cn(
            "input-base min-h-24 resize-y leading-6",
            error && "border-danger/60",
            className
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          {...props}
        />
      </Field>
    );
  }
);
Textarea.displayName = "Textarea";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  hint?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    { label, error, hint, required, id, className, options, placeholder, ...props },
    ref
  ) => {
    const inputId = id ?? props.name;
    return (
      <Field
        label={label}
        htmlFor={inputId ?? ""}
        error={error}
        hint={hint}
        required={required}
      >
        <select
          ref={ref}
          id={inputId}
          suppressHydrationWarning
          className={cn("input-base appearance-none", error && "border-danger/60", className)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          {...props}
        >
          {placeholder ? (
            <option value="" disabled>
              {placeholder}
            </option>
          ) : null}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </Field>
    );
  }
);
Select.displayName = "Select";
