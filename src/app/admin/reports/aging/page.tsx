import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Empty, Section } from "@/components/bits";
import { BackToReports, CsvLink, Figure } from "@/components/reports/report-bits";
import { formatDate } from "@/lib/dates";
import { PARTNER_STATUS } from "@/lib/labels";
import { formatPeso } from "@/lib/money";
import { AGING_BUCKETS, getAging, type AgingRow } from "@/lib/reports/data";

export const metadata = { title: "Unpaid by age · LOFROST" };

const total = (rows: AgingRow[], key: keyof AgingRow) => rows.reduce((s, r) => s + (r[key] as number), 0);

export default async function AgingPage() {
  const { rows, error } = await getAging();
  return (
    <>
      <BackToReports />
      <PageTitle subtitle="Days since delivery. Payments pay the oldest delivery first.">Unpaid by age</PageTitle>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}

      <Card className="mb-5">
        <div className="space-y-1" data-testid="aging-total">
          {AGING_BUCKETS.map((b) => (
            <Figure key={b.key} label={b.label}>
              {formatPeso(total(rows, b.key))}
            </Figure>
          ))}
          <div className="border-t border-slate-200 pt-2">
            <Figure label={`Total unpaid (${rows.length} ${rows.length === 1 ? "store" : "stores"})`} strong>
              {formatPeso(total(rows, "balance_centavos"))}
            </Figure>
          </div>
        </div>
        <div className="mt-4">
          <CsvLink report="aging" />
        </div>
      </Card>

      <Section title="Stores, oldest unpaid first">
        {rows.length === 0 && !error ? (
          <Empty>No store owes anything.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.partner_id} data-testid="aging-row">
                <Link
                  href={`/admin/partners/${r.partner_id}/statement`}
                  className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold">{r.store_name}</p>
                      <p className="text-sm text-slate-600">
                        {[r.barangay, r.collector_name ? `Collector: ${r.collector_name}` : "No collector"].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <p className="shrink-0 text-lg font-bold">{formatPeso(r.balance_centavos)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.partner_status !== "active" ? <Badge tone="gray">{PARTNER_STATUS[r.partner_status]}</Badge> : null}
                    {r.days_over_30_centavos > 0 ? <Badge tone="red">Over 30 days: {formatPeso(r.days_over_30_centavos)}</Badge> : null}
                    {r.days_15_30_centavos > 0 ? <Badge tone="amber">15–30 days: {formatPeso(r.days_15_30_centavos)}</Badge> : null}
                    {r.days_8_14_centavos > 0 ? <Badge tone="amber">8–14 days: {formatPeso(r.days_8_14_centavos)}</Badge> : null}
                    {r.days_1_7_centavos > 0 ? <Badge tone="gray">1–7 days: {formatPeso(r.days_1_7_centavos)}</Badge> : null}
                    {r.current_centavos > 0 ? <Badge tone="gray">Today: {formatPeso(r.current_centavos)}</Badge> : null}
                  </div>
                  {r.oldest_unpaid_date ? (
                    <p className="mt-2 text-sm text-slate-600">Oldest unpaid delivery: {formatDate(r.oldest_unpaid_date)}</p>
                  ) : null}
                  {r.pending_gcash_centavos > 0 ? (
                    <p className="text-sm text-amber-800">GCash waiting for check: {formatPeso(r.pending_gcash_centavos)}</p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
