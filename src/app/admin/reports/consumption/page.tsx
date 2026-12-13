import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Empty, Section } from "@/components/bits";
import { BackToReports, CsvLink } from "@/components/reports/report-bits";
import { formatDate } from "@/lib/dates";
import { CONSUMPTION_WEEKS, getConsumption, type ConsumptionRow } from "@/lib/reports/data";

export const metadata = { title: "Premix per week · LOFROST" };

const HALF = CONSUMPTION_WEEKS / 2;

function Change({ row }: { row: ConsumptionRow }) {
  if (row.change_pct === null) {
    return row.recent_packs + row.this_week_packs > 0 ? <Badge tone="blue">New</Badge> : <Badge tone="gray">No premix yet</Badge>;
  }
  if (row.change_pct < 0) return <Badge tone="red">Down {-row.change_pct}%</Badge>;
  if (row.change_pct > 0) return <Badge tone="green">Up {row.change_pct}%</Badge>;
  return <Badge tone="gray">Same</Badge>;
}

/** Packs per week as small bars (one color); the numbers under the bars are the data. */
function WeekBars({ row }: { row: ConsumptionRow }) {
  const values = [...row.weekly_packs, row.this_week_packs];
  const max = Math.max(1, ...values);
  return (
    <div className="mt-3" role="img" aria-label={`Packs per week, oldest first: ${row.weekly_packs.join(", ")}. This week so far: ${row.this_week_packs}.`}>
      <div className="flex h-16 items-end gap-0.5">
        {values.map((v, i) => {
          const thisWeek = i === values.length - 1;
          const label = thisWeek ? "This week so far" : `Week of ${formatDate(row.week_starts[i])}`;
          return (
            <div key={i} className="flex h-full flex-1 items-end" title={`${label}: ${v} ${v === 1 ? "pack" : "packs"}`}>
              <div
                className={`w-full rounded-t ${thisWeek ? "bg-brand-500/40" : "bg-brand-600"}`}
                style={{ height: v === 0 ? "2px" : `${Math.max(8, (v / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-0.5 text-center text-xs text-slate-600" aria-hidden>
        {values.map((v, i) => (
          <span key={i} className="flex-1">
            {v}
          </span>
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-xs text-slate-500" aria-hidden>
        <span>{CONSUMPTION_WEEKS} weeks ago</span>
        <span>now</span>
      </div>
    </div>
  );
}

export default async function ConsumptionPage() {
  const { rows, error } = await getConsumption();
  return (
    <>
      <BackToReports />
      <PageTitle subtitle={`Premix packs delivered each week (Mon–Sun). Last ${HALF} weeks compared with the ${HALF} weeks before. Stores that slowed down most are first.`}>
        Premix per week
      </PageTitle>
      <div className="mb-5">
        <CsvLink report="consumption" />
      </div>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      <Section title={`Active stores (${rows.length})`}>
        {rows.length === 0 && !error ? (
          <Empty>No active stores.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.partner_id} data-testid="consumption-row">
                <Link href={`/admin/partners/${r.partner_id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold">{r.store_name}</p>
                      <p className="text-sm text-slate-600">
                        Last {HALF} weeks: {r.recent_packs} · {HALF} weeks before: {r.previous_packs}
                      </p>
                    </div>
                    <Change row={r} />
                  </div>
                  <WeekBars row={r} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
