import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card } from "@/components/bits";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatBalance, formatPeso } from "@/lib/money";
import type { Statement, StatementEntry } from "@/lib/payments/data";
import type { StatementPeriod } from "@/lib/statement";
import { LogoWide } from "@/components/brand";

/**
 * This month / Last month / pick dates. Plain GET form, so it works without JavaScript.
 * `keep` = other URL options to carry along (e.g. a report's grouping).
 */
export function PeriodPicker({
  basePath,
  period,
  keep = {},
}: {
  basePath: string;
  period: StatementPeriod;
  keep?: Record<string, string>;
}) {
  const href = (key: StatementPeriod["period"]) => {
    const q = new URLSearchParams(keep);
    if (key !== "this_month") q.set("period", key);
    const qs = q.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const chip = (key: StatementPeriod["period"], label: string) => (
    <Link
      href={href(key)}
      className={`flex min-h-11 items-center rounded-full px-4 text-base font-medium ring-1 ${
        period.period === key ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mb-5 space-y-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        {chip("this_month", "This month")}
        {chip("last_month", "Last month")}
      </div>
      <form method="get" action={basePath} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="period" value="custom" />
        {Object.entries(keep).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">From</span>
          <input type="date" name="from" defaultValue={period.from} required className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">To</span>
          <input type="date" name="to" defaultValue={period.to} required className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
        </label>
        <button type="submit" className="min-h-12 rounded-xl bg-brand-600 px-4 text-base font-semibold text-white">
          Show
        </button>
      </form>
    </div>
  );
}

function Line({ label, value, strong = false, testId }: { label: string; value: string; strong?: boolean; testId?: string }) {
  return (
    <p className={`flex justify-between gap-3 ${strong ? "text-lg font-bold" : "text-base"}`}>
      <span>{label}</span>
      <span className="shrink-0 whitespace-nowrap" data-testid={testId}>{value}</span>
    </p>
  );
}

/**
 * Statement of account: balance at the start, every order and payment with the running balance,
 * balance at the end. `entryHref` links lines to their order / receipt; `entryAction` (admin) adds
 * a control under a line, e.g. "Correct this".
 */
export function StatementView({
  statement: s,
  entryHref,
  entryAction,
}: {
  statement: Statement;
  entryHref?: (e: StatementEntry) => string | null;
  entryAction?: (e: StatementEntry) => ReactNode;
}) {
  return (
    <div className="space-y-4">
      <Card className="print:shadow-none print:ring-0">
        <div className="mb-3 border-b border-slate-100 pb-3">
          <LogoWide height={32} className="mb-1" />
          <p className="text-base font-semibold">Statement of account</p>
          <p className="text-base">
            {s.store_name} · {s.owner_name}
          </p>
          {s.address || s.barangay ? (
            <p className="text-sm text-slate-500">{[s.address, s.barangay].filter(Boolean).join(", ")}</p>
          ) : null}
          <p className="mt-1 text-sm text-slate-600" data-testid="statement-period">
            {formatDate(s.from)} – {formatDate(s.to)}
          </p>
        </div>
        <div className="space-y-1">
          <Line label={`Balance on ${formatDate(s.from)}`} value={formatBalance(s.opening_centavos)} testId="opening" />
          <Line label="Orders (and corrections)" value={`+ ${formatPeso(s.charges_centavos)}`} />
          <Line label="Payments (and corrections)" value={`− ${formatPeso(s.credits_centavos)}`} />
          <div className="border-t border-slate-200 pt-1">
            <Line label={`Balance on ${formatDate(s.to)}`} value={formatBalance(s.closing_centavos)} strong testId="closing" />
          </div>
        </div>
        {s.pending_gcash_centavos > 0 ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">
            {formatPeso(s.pending_gcash_centavos)} sent by GCash is still waiting for LOFROST to check and is not included yet.
          </p>
        ) : null}
      </Card>

      {s.entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-base text-slate-600">
          No orders or payments in these dates.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 print:shadow-none" data-testid="statement-entries">
          {s.entries.map((e) => {
            const href = entryHref?.(e) ?? null;
            const title = (
              <span className={e.reversed ? "text-slate-500 line-through" : ""}>{e.description}</span>
            );
            return (
              <li key={e.id} className="px-4 py-3" data-testid="statement-entry">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-500">{formatDate(e.entry_date)}</p>
                    <p className="text-base">
                      {href ? (
                        <Link href={href} className="underline decoration-slate-300">
                          {title}
                        </Link>
                      ) : (
                        title
                      )}
                    </p>
                    {e.reversed ? (
                      <span className="mt-1 inline-block">
                        <Badge tone="gray">Corrected</Badge>
                      </span>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-base font-semibold ${e.amount_centavos < 0 ? "text-green-700" : ""}`}>
                      {e.amount_centavos < 0 ? `− ${formatPeso(-e.amount_centavos)}` : `+ ${formatPeso(e.amount_centavos)}`}
                    </p>
                    <p className="text-sm text-slate-500">Balance {formatBalance(e.balance_centavos)}</p>
                  </div>
                </div>
                {entryAction ? entryAction(e) : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-sm text-slate-500">Made {formatDateTime(s.generated_at)}. Balance is computed from every order and payment.</p>
    </div>
  );
}
