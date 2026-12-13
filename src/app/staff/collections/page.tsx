import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, Section } from "@/components/bits";
import { TaskCard } from "@/components/collections/task-view";
import { getTasksForDate, getUnremittedCash } from "@/lib/collections/data";
import { getBalances, groupStops } from "@/lib/delivery/data";
import { getCurrentUser } from "@/lib/auth/session";
import { formatDate, todayPH } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { CacheForOffline } from "@/components/offline/cache-for-offline";

export const metadata = { title: "Collections · LOFROST" };

export default async function StaffCollectionsPage() {
  const today = todayPH();
  const user = await getCurrentUser();
  const [{ tasks, error }, cash] = await Promise.all([getTasksForDate(today), getUnremittedCash(user?.id)]);
  const balances = await getBalances([...new Set(tasks.map((t) => t.partner_id))]);
  const owedNow = (partnerId: string) => {
    const b = balances.get(partnerId);
    return b ? b.balance - b.pendingGcash : null;
  };
  const toVisit = tasks.filter((t) => t.status === "pending");
  const done = tasks.filter((t) => t.status !== "pending");
  const cashTotal = cash.reduce((n, c) => n + c.amount_centavos, 0);

  return (
    <>
      <PageTitle subtitle={formatDate(today)}>Today&apos;s collections</PageTitle>
      <CacheForOffline urls={["/staff", ...toVisit.map((t) => `/staff/collections/${t.id}`)]} />
      <Link href="/staff/cash" className="mb-6 block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
        <p className="text-base text-slate-600">Cash on hand</p>
        <p className="text-2xl font-bold" data-testid="cash-on-hand">{formatPeso(cashTotal)}</p>
        <p className="text-sm text-slate-500">Give this to the LOFROST office at the end of the day.</p>
      </Link>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}

      {toVisit.length === 0 ? (
        <div className="mb-8">
          <Empty>{done.length > 0 ? "All stores visited. Great work!" : "No collections for you today."}</Empty>
        </div>
      ) : (
        groupStops(toVisit).map((r) => (
          <Section key={r.route} title={`${r.route} (${r.barangays.reduce((n, b) => n + b.stops.length, 0)})`}>
            {r.barangays.map((b) => (
              <div key={b.barangay} className="mb-4">
                <h3 className="mb-2 text-base font-medium text-slate-600">{b.barangay}</h3>
                <ul className="space-y-3">
                  {b.stops.map((t) => (
                    <TaskCard key={t.id} task={t} owedNow={owedNow(t.partner_id)} href={`/staff/collections/${t.id}`} />
                  ))}
                </ul>
              </div>
            ))}
          </Section>
        ))
      )}

      {done.length > 0 ? (
        <Section title={`Done today (${done.length})`}>
          <ul className="space-y-3">
            {done.map((t) => (
              <TaskCard key={t.id} task={t} owedNow={null} href={`/staff/collections/${t.id}`} />
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
