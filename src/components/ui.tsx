"use client";

import { useFormStatus } from "react-dom";
import { createContext, startTransition, use, type ComponentProps, type ReactNode } from "react";

const PendingContext = createContext(false);

/**
 * A form that submits to a server action WITHOUT React's automatic reset, so whatever the person
 * typed stays on screen when the server answers with an error. Pass `pending` from useActionState.
 * (To clear it after success, give it a new `key`.)
 */
export function ActionForm({
  action,
  pending,
  children,
  ...props
}: Omit<ComponentProps<"form">, "action" | "onSubmit"> & {
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  return (
    <PendingContext value={pending}>
      <form
        {...props}
        onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => action(formData));
        }}
      >
        {children}
      </form>
    </PendingContext>
  );
}

/** Big, thumb-friendly submit button. Disables itself while the form is submitting. */
export function SubmitButton({
  children,
  pendingText = "Please wait…",
  variant = "primary",
  fullWidth = true,
  className = "",
  ...props
}: ComponentProps<"button"> & {
  pendingText?: string;
  variant?: "primary" | "secondary" | "danger";
  fullWidth?: boolean;
}) {
  const formStatus = useFormStatus();
  const pending = formStatus.pending || use(PendingContext);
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
      className={`min-h-12 ${fullWidth ? "w-full" : ""} rounded-xl px-4 text-base font-semibold ${styles} ${className}`}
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

export function Textarea({ label, ...props }: ComponentProps<"textarea"> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <textarea
        rows={3}
        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        {...props}
      />
    </label>
  );
}

/** Peso amount typed as text ("380" or "380.50"); the server converts it to centavos. */
export function MoneyField({ label, hint, ...input }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <span className="flex min-h-12 items-center rounded-xl border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
        <span className="pl-4 text-lg text-slate-500">₱</span>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          className="min-h-12 w-full rounded-xl bg-transparent px-2 text-lg outline-none"
          {...input}
        />
      </span>
      {hint ? <span className="mt-1 block text-sm text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({ label, hint, ...input }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  return (
    <label className="flex min-h-12 items-start gap-3 py-1">
      <input type="checkbox" className="mt-1 h-6 w-6 shrink-0 accent-brand-600" {...input} />
      <span>
        <span className="block text-base font-medium text-slate-800">{label}</span>
        {hint ? <span className="block text-sm text-slate-500">{hint}</span> : null}
      </span>
    </label>
  );
}
