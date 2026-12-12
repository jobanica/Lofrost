"use client";

import { useFormStatus } from "react-dom";
import type { ComponentProps, ReactNode } from "react";

/** Big, thumb-friendly submit button. Disables itself while the form is submitting. */
export function SubmitButton({
  children,
  pendingText = "Please wait…",
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { pendingText?: string; variant?: "primary" | "secondary" | "danger" }) {
  const { pending } = useFormStatus();
  const styles = {
    primary: "bg-brand-600 text-white active:bg-brand-700 disabled:bg-brand-500/60",
    secondary: "bg-white text-brand-700 ring-1 ring-brand-600 active:bg-brand-50 disabled:opacity-60",
    danger: "bg-white text-red-700 ring-1 ring-red-600 active:bg-red-50 disabled:opacity-60",
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending || props.disabled}
      aria-busy={pending}
      className={`min-h-12 w-full rounded-xl px-4 text-base font-semibold ${styles} ${className}`}
      {...props}
    >
      {pending ? pendingText : children}
    </button>
  );
}

export function Field({
  label,
  hint,
  ...input
}: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <input
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-lg outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        {...input}
      />
      {hint ? <span className="mt-1 block text-sm text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Select({
  label,
  children,
  ...select
}: ComponentProps<"select"> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <select
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-lg outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        {...select}
      >
        {children}
      </select>
    </label>
  );
}

export function Alert({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  if (!children) return null;
  const styles = kind === "error" ? "bg-red-50 text-red-800 ring-red-200" : "bg-green-50 text-green-800 ring-green-200";
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-base ring-1 ${styles}`}>
      {children}
    </p>
  );
}
