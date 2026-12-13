import { randomUUID } from "node:crypto";
import { PageTitle } from "@/components/app-shell";
import { Card, Empty, Section } from "@/components/bits";
import { DifferenceBadge } from "@/components/collections/difference-badge";
import { getUnremittedCash, listRemittances, type CashRow } from "@/lib/collections/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { PAYMENT_SOURCE } from "@/lib/labels";
import { RemittanceForm } from "./remittance-form";

export const metadata = { title: "Remittances · LOFROST" };

export default async function RemittancesPage({ searchParams }: PageProps<"/admin/remittances">) {
  const { saved } = await searchParams;
  const [cash, remittances] = await Promise.all([getUnremittedCash(), listRemittances(50)]);
  const byStaff = new Map<string, CashRow[]>();
  for (const c of cash) byStaff.set(c.collected_by, [...(byStaff.get(c.collected_by) ?? []), c]);
  const justSaved = typeof saved === "string" ? remittances.find((r) => r.id === saved) : undefined;

  return (
    <>
      <PageTitle subtitle="Count the cash riders and collectors hand over">Remittances</PageTitle>
      {justSaved ? (
        <p role="status" className={`mb-4 rounded-xl px-4 py-3 text-base font-medium ring-1 ${justSaved.difference_centavos < 0 ? "bg-red-50 text-red-800 ring-red-200" : "bg-green-50 text-green-800 ring-green-200"}`}>
          Saved for {justSaved.staff?.full_name}.{" "}
          {justSaved.difference_centavos < 0
            ? `Short ${formatPeso(-justSaved.difference_centavos)}.`
            : justSaved.difference_centavos > 0
              ? `Over ${formatPeso(justSaved.difference_centavos)}.`
              : "Exact amount."}
        </p>
      ) : null}

      <Section title="Cash with staff">
        {byStaff.size === 0 ? (
          <Empty>No cash waiting to be handed over.</Empty>
        ) : (
          <div className="space-y-4">
            {[...byStaff.entries()].map(([staffId, rows]) => {
              const expected = rows.reduce((n, r) => n + r.amount_centavos, 0);
              return (
                <Card key={staffId}>
                  <div className="flex items-start justify-between gap-3" data-testid="staff-cash">
                    <div>
                      <p className="text-lg font-semibold">{rows[0].collector?.full_name}</p>
                      <p className="text-sm text-slate-500">{rows.length} cash {rows.length === 1 ? "payment" : "payments"}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-slate-500">Expected</p>
                      <p className="text-2xl font-bold">{formatPeso(expected)}</p>
                    </div>
                  </div>
                  <details className="mt-2">
                    <summary className="min-h-11 cursor-pointer py-2 text-base text-brand-700">See payments</summary>
                    <ul className="divide-y divide-slate-100 text-base">
                      {rows.map((r) => (
                        <li key={r.id} className="flex justify-between gap-3 py-2">
                          <span>
                            {r.partners?.store_name}
                            <span className="block text-sm text-slate-500">
                              {r.receipt_no} · {PAYMENT_SOURCE[r.source]} · {formatDateTime(r.paid_at)}
                            </span>
                          </span>
                          <span className="font-semibold">{formatPeso(r.amount_centavos)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                  <RemittanceForm staffId={staffId} expected={expected} idempotencyKey={randomUUID()} />
                </Card>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Past remittances">
        {remittances.length === 0 ? (
          <Empty>None yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {remittances.map((r) => (
              <li key={r.id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ${r.difference_centavos < 0 ? "ring-red-300" : "ring-slate-200"}`} data-testid="remittance">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-semibold">
                      {r.staff?.full_name} · {formatDate(r.remit_date)}
                    </p>
                    <p className="text-sm text-slate-500">
                      Expected {formatPeso(r.expected_cash_centavos)} · counted {formatPeso(r.remitted_cash_centavos)}
                      {r.receiver ? ` · by ${r.receiver.full_name}` : ""}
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
