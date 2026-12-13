import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Card, Empty, Section } from "@/components/bits";
import { BackToReports, CsvLink } from "@/components/reports/report-bits";
import { formatDate } from "@/lib/dates";
import { formatMobile } from "@/lib/phone";
import { getInactive, getInactiveDays } from "@/lib/reports/data";
import { InactiveDaysForm } from "./days-form";

export const metadata = { title: "Stores not ordering · LOFROST" };

export default async function InactivePage() {
  const [{ rows, error }, days] = await Promise.all([getInactive(), getInactiveDays()]);
  return (
    <>
      <BackToReports />
      <PageTitle subtitle={`Active stores with no order in the last ${days} days (cancelled orders do not count).`}>
        Stores not ordering
      </PageTitle>
      <Card className="mb-5">
        <InactiveDaysForm days={days} />
      </Card>
      <div className="mb-5">
        <CsvLink report="inactive" />
      </div>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      <Section title={`Stores (${rows.length})`}>
        {rows.length === 0 && !error ? (
          <Empty>Every active store ordered in the last {days} days.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.partner_id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" data-testid="inactive-row">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/admin/partners/${r.partner_id}`} className="min-h-11 text-lg font-semibold text-brand-700">
                    {r.store_name}
                  </Link>
                  <p className="shrink-0 text-base font-semibold text-red-700">{r.days_without_order} days</p>
                </div>
                <p className="text-sm text-slate-600">{[r.owner_name, r.barangay].filter(Boolean).join(" · ")}</p>
                <p className="text-base text-slate-700">
                  {r.last_order_date ? `Last order: ${formatDate(r.last_order_date)}` : "Never ordered"}
                </p>
                {r.mobile ? (
                  <a
                    href={`tel:${r.mobile}`}
                    className="mt-2 inline-flex min-h-12 items-center rounded-xl px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50"
                  >
                    Call {formatMobile(r.mobile)}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
