import { PageTitle, ComingSoon } from "@/components/app-shell";
import { Empty, Section } from "@/components/bits";
import { getBalances, getMyStops, groupStops, type StopRow } from "@/lib/delivery/data";
import { formatDate, todayPH } from "@/lib/dates";
import { StopCard } from "./stop-card";

export const metadata = { title: "Deliveries · LOFROST" };

export default async function StaffHome() {
  const today = todayPH();
  const { stops, error } = await getMyStops(today);
  const balances = await getBalances([...new Set(stops.map((s) => s.partner_id))]);
  const due = stops.filter((s) => s.status !== "delivered" && (s.delivery_date ?? today) <= today);
  const done = stops.filter((s) => s.status === "delivered");
  const later = stops.filter((s) => s.status !== "delivered" && (s.delivery_date ?? today) > today);
  const balanceOf = (s: StopRow) => balances.get(s.partner_id)?.balance ?? 0;

  return (
    <>
      <PageTitle subtitle={formatDate(today)}>Today&apos;s deliveries</PageTitle>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}

      {due.length === 0 ? (
        <div className="mb-8">
          <Empty>{done.length > 0 ? "All done for today. Great work!" : "No deliveries for you today."}</Empty>
        </div>
      ) : (
        groupStops(due).map((r) => (
          <Section key={r.route} title={`${r.route} (${r.barangays.reduce((n, b) => n + b.stops.length, 0)})`}>
            {r.barangays.map((b) => (
              <div key={b.barangay} className="mb-4">
                <h3 className="mb-2 text-base font-medium text-slate-600">{b.barangay}</h3>
                <ul className="space-y-3">
                  {b.stops.map((s) => (
                    <StopCard key={s.id} stop={s} balance={balanceOf(s)} today={today} />
                  ))}
                </ul>
              </div>
            ))}
          </Section>
        ))
      )}

      {done.length > 0 ? (
        <Section title={`Delivered today (${done.length})`}>
          <ul className="space-y-3">
            {done.map((s) => (
              <StopCard key={s.id} stop={s} balance={balanceOf(s)} today={today} />
            ))}
          </ul>
        </Section>
      ) : null}

      {later.length > 0 ? (
        <Section title="Coming up">
          <ul className="space-y-3">
            {later.map((s) => (
              <li key={s.id} className="rounded-2xl bg-white p-4 text-base ring-1 ring-slate-200">
                <span className="font-semibold">{s.partners?.store_name}</span> · {s.delivery_date ? formatDate(s.delivery_date) : ""}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <ComingSoon phase={7}>Your collections and cash to remit will show here.</ComingSoon>
    </>
  );
}
