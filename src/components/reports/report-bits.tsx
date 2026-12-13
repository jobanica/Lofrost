import Link from "next/link";
import type { ReactNode } from "react";

/** Plain download link to the CSV route (a real <a>, not prefetched). */
export function CsvLink({ report, params = {} }: { report: string; params?: Record<string, string> }) {
  const q = new URLSearchParams({ report, ...params });
  return (
    <a
      href={`/admin/reports/export?${q.toString()}`}
      download
      data-testid="csv-link"
      className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50"
    >
      Download CSV
    </a>
  );
}

export function BackToReports() {
  return (
    <Link href="/admin/reports" className="mb-3 inline-flex min-h-11 items-center text-base font-medium text-brand-700">
      ← All reports
    </Link>
  );
}

/** One label / value line in a summary card. */
export function Figure({ label, children, strong = false, testId }: { label: string; children: ReactNode; strong?: boolean; testId?: string }) {
  return (
    <p className={`flex justify-between gap-3 ${strong ? "text-lg font-bold" : "text-base"}`}>
      <span className="text-slate-600">{label}</span>
      <span className="shrink-0 whitespace-nowrap text-slate-900" data-testid={testId}>
        {children}
      </span>
    </p>
  );
}

/** Option chips that are plain links (?key=value). */
export function Chips({ items, current, label }: { items: { key: string; label: string; href: string }[]; current: string; label: string }) {
  return (
    <nav className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label={label}>
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          aria-current={i.key === current ? "page" : undefined}
          className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-base font-medium ring-1 ${
            i.key === current ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"
          }`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
