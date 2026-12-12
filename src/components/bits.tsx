import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Server-friendly display pieces.

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>{children}</div>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const BADGE_TONES = {
  green: "bg-green-100 text-green-800",
  amber: "bg-amber-100 text-amber-800",
  red: "bg-red-100 text-red-800",
  blue: "bg-brand-100 text-brand-900",
  gray: "bg-slate-200 text-slate-700",
} as const;

export function Badge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${BADGE_TONES[tone]}`}>{children}</span>;
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: "primary" | "secondary" }) {
  const styles =
    variant === "primary"
      ? "bg-brand-600 text-white active:bg-brand-700"
      : "bg-white text-brand-700 ring-1 ring-brand-600 active:bg-brand-50";
  return (
    <Link
      className={`inline-flex min-h-12 items-center justify-center rounded-xl px-4 text-base font-semibold ${styles} ${className}`}
      {...props}
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-base text-slate-600">{children}</p>;
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-base text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}
