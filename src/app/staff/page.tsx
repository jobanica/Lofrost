import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, Section } from "@/components/bits";
import { getBalances, getMyStops, groupStops, type StopRow } from "@/lib/delivery/data";
import { formatDate, todayPH } from "@/lib/dates";
import { StopCard } from "./stop-card";
import { getTasksForDate, getUnremittedCash } from "@/lib/collections/data";
import { getCurrentUser } from "@/lib/auth/session";
import { formatPeso } from "@/lib/money";
import { CacheForOffline } from "@/components/offline/cache-for-offline";
import { InstallPrompt } from "@/components/pwa/install-prompt";

export const metadata = { title: "Deliveries · LOFROST" };

export default async function StaffHome() {
  const today = todayPH();
  const user = await getCurrentUser();
  const [{ stops, error }, { tasks }, cash] = await Promise.all([
    getMyStops(today),
    getTasksForDate(today),
    getUnremittedCash(user?.id),
  ]);
  const toCollect = tasks.filter((t) => t.status === "pending").length;
  const cashTotal = cash.reduce((n, c) => n + c.amount_centavos, 0);
  const balances = await getBalances([...new Set(stops.map((s) => s.partner_id))]);
  const due = stops.filter((s) => s.status !== "delivered" && (s.delivery_date ?? today) <= today);
  const done = stops.filter((s) => s.status === "delivered");
  const later = stops.filter((s) => s.status !== "delivered" && (s.delivery_date ?? today) > today);
  const balanceOf = (s: StopRow) => balances.get(s.partner_id)?.balance ?? 0;

  return (
    <>
      <PageTitle subtitle={formatDate(today)}>Today&apos;s deliveries</PageTitle>
      <InstallPrompt />
      <CacheForOffline
        urls={[
          ...due.filter((s) => s.status === "out_for_delivery").map((s) => `/staff/deliveries/${s.id}`),
          "/staff/collections",
          ...tasks.filter((t) => t.status === "pending").map((t) => `/staff/collections/${t.id}`),
        ]}
      />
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

      <div className="grid grid-cols-2 gap-3">
        <Link href="/staff/collections" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
          <p className="text-base text-slate-600">Collections today</p>
          <p className="text-2xl font-bold" data-testid="collections-count">{toCollect}</p>
          <p className="text-sm text-slate-500">{toCollect === 1 ? "store to visit" : "stores to visit"}</p>
        </Link>
        <Link href="/staff/cash" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
          <p className="text-base text-slate-600">Cash on hand</p>
          <p className="text-2xl font-bold">{formatPeso(cashTotal)}</p>
          <p className="text-sm text-slate-500">give to the office</p>
        </Link>
      </div>
    </>
  );
}
