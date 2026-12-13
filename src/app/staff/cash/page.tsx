import { PageTitle } from "@/components/app-shell";
import { Card, Empty, Section } from "@/components/bits";
import { getUnremittedCash, listRemittances } from "@/lib/collections/data";
import { getCurrentUser } from "@/lib/auth/session";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { PAYMENT_SOURCE } from "@/lib/labels";
import { DifferenceBadge } from "@/components/collections/difference-badge";

export const metadata = { title: "Cash on hand · LOFROST" };

export default async function StaffCashPage() {
  const user = await getCurrentUser();
  const [cash, remittances] = await Promise.all([getUnremittedCash(user?.id), listRemittances(20)]);
  const total = cash.reduce((n, c) => n + c.amount_centavos, 0);

  return (
    <>
      <PageTitle subtitle="Cash you collected that the office has not counted yet">Cash on hand</PageTitle>
      <Card className="mb-6">
        <p className="text-base text-slate-600">Give to the LOFROST office</p>
        <p className="text-3xl font-bold" data-testid="cash-on-hand">{formatPeso(total)}</p>
        <p className="text-sm text-slate-500">{cash.length} {cash.length === 1 ? "payment" : "payments"}. The office counts it and records it.</p>
      </Card>

      <Section title="Cash payments">
        {cash.length === 0 ? (
          <Empty>No cash on hand.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {cash.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="text-base font-semibold">{c.partners?.store_name}</p>
                  <p className="text-sm text-slate-500">
                    {c.receipt_no} · {PAYMENT_SOURCE[c.source]} · {formatDateTime(c.paid_at)}
                  </p>
                </div>
                <p className="shrink-0 text-base font-bold">{formatPeso(c.amount_centavos)}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Handed to the office">
        {remittances.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {remittances.map((r) => (
              <li key={r.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold">{formatDate(r.remit_date)}</p>
                    <p className="text-sm text-slate-500">
                      Expected {formatPeso(r.expected_cash_centavos)} · counted {formatPeso(r.remitted_cash_centavos)}
                    </p>
                    {r.notes ? <p className="text-sm text-slate-600">Note: {r.notes}</p> : null}
                  </div>
                  <DifferenceBadge difference={r.difference_centavos} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
