import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Icon, type IconName } from "./nav-icons";

// Server-friendly display pieces.

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>{children}</div>;
}

/** Round white icon badge used on tiles and summary cards. */
export function IconBadge({ icon }: { icon: IconName }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-brand-100">
      <Icon name={icon} className="h-5 w-5" />
    </span>
  );
}

/** A number tile (home screens): round icon and the big number, then what it is and a short line. */
export function StatTile({
  href,
  icon,
  label,
  value,
  testId,
  valueTestId,
  children,
}: {
  href: string;
  icon: IconName;
  label: string;
  value: string;
  testId?: string;
  valueTestId?: string;
  children?: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className="block rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-100 active:bg-brand-100 lg:hover:bg-brand-100"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <IconBadge icon={icon} />
        <p className="text-2xl font-extrabold tracking-tight text-slate-900" data-testid={valueTestId}>
          {value}
        </p>
      </div>
      <p className="mt-2 text-sm font-medium text-slate-700">{label}</p>
      {children ? <div className="mt-0.5 text-sm text-slate-500">{children}</div> : null}
    </Link>
  );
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
  green: "bg-green-50 text-green-800 ring-green-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-800 ring-red-200",
  blue: "bg-brand-50 text-brand-800 ring-brand-200",
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
} as const;

const BADGE_DOTS = {
  green: "bg-green-600",
  amber: "bg-amber-500",
  red: "bg-red-600",
  blue: "bg-brand-500",
  gray: "bg-slate-400",
} as const;

/** Status pill: coloured dot + word (the word carries the meaning, the colour only helps). */
export function Badge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium whitespace-nowrap ring-1 ${BADGE_TONES[tone]}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${BADGE_DOTS[tone]}`} aria-hidden />
      {children}
    </span>
  );
}

/**
 * Filter tabs (plain links, ?key=value). Phone: a row of pills in a grey track, the open one white.
 * Computer: underlined tabs. Scrolls sideways when there are many.
 */
export function FilterTabs({
  items,
  label,
  className = "mb-4",
}: {
  items: { label: string; href: string; active: boolean }[];
  label: string;
  className?: string;
}) {
  return (
    <nav
      className={`flex gap-1 overflow-x-auto rounded-full bg-slate-100 p-1 lg:rounded-none lg:border-b lg:border-slate-200 lg:bg-transparent lg:p-0 ${className}`}
      aria-label={label}
    >
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-base lg:-mb-px lg:min-h-12 lg:rounded-none lg:border-b-2 lg:px-3 ${
            i.active
              ? "bg-white font-semibold text-brand-700 shadow-sm lg:border-brand-600 lg:bg-transparent lg:shadow-none"
              : "font-medium text-slate-500 lg:border-transparent lg:hover:text-slate-800"
          }`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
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
