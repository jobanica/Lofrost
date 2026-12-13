import { PageTitle } from "@/components/app-shell";
import { Card, Empty, Section } from "@/components/bits";
import { PeriodPicker } from "@/components/payments/statement-view";
import { BackToReports, CsvLink, Figure } from "@/components/reports/report-bits";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { getCollectorResults } from "@/lib/reports/data";
import { percent, reportPeriod } from "@/lib/reports/params";

export const metadata = { title: "Collector results · LOFROST" };

const pct = (part: number, whole: number) => {
  const p = percent(part, whole);
  return p === null ? "" : ` (${p}%)`;
};

export default async function CollectorsPage({ searchParams }: PageProps<"/admin/reports/collectors">) {
  const period = reportPeriod(await searchParams);
  const { rows, error } = await getCollectorResults(period.from, period.to);
  const periodQuery: Record<string, string> =
    period.period === "custom" ? { period: "custom", from: period.from, to: period.to } : period.period === "last_month" ? { period: "last_month" } : {};

  return (
    <>
      <BackToReports />
      <PageTitle subtitle="Stores to visit for unpaid balances, and how much was collected. “Already paid” stores are not counted in the amount to collect.">
        Collector results
      </PageTitle>
      <PeriodPicker basePath="/admin/reports/collectors" period={period} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {formatDate(period.from)} – {formatDate(period.to)}
        </p>
        <CsvLink report="collectors" params={periodQuery} />
      </div>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      <Section title="Per collector">
        {rows.length === 0 && !error ? (
          <Empty>No collections in these dates.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.collector_id ?? "none"} data-testid="collector-row">
                <Card>
                  <p className="mb-2 text-lg font-semibold">{r.collector_name ?? "No collector yet"}</p>
                  <div className="space-y-1">
                    <Figure label="Stores visited">
                      {r.visited} of {r.tasks}
                      {pct(r.visited, r.tasks)}
                    </Figure>
                    <Figure label="Collected" strong>
                      {formatPeso(r.collected_centavos)}
                      <span className="font-normal text-slate-600">{pct(r.collected_centavos, r.due_centavos)}</span>
                    </Figure>
                    <Figure label="Amount to collect">{formatPeso(r.due_centavos)}</Figure>
                  </div>
                  <p className="mt-3 text-sm text-slate-700">
                    {[
                      `Collected ${r.collected}`,
                      `Partial ${r.partial}`,
                      `Not collected ${r.not_collected}`,
                      r.paid_elsewhere ? `Already paid ${r.paid_elsewhere}` : null,
                      r.not_visited ? `Not visited ${r.not_visited}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {r.not_collected > 0 ? (
                    <p className="text-sm text-slate-600">
                      Why not: store closed {r.store_closed} · no cash {r.no_cash} · promised a date {r.promised_date}
                    </p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
