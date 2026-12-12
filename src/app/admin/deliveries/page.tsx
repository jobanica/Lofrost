import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, Section } from "@/components/bits";
import { OrderStatusBadge } from "@/components/order/order-view";
import { createClient } from "@/lib/supabase/server";
import { formatDate, isIsoDate, todayPH } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import type { OrderStatus } from "@/lib/labels";

export const metadata = { title: "Deliveries · LOFROST" };

type Row = {
  id: string;
  order_no: string;
  status: OrderStatus;
  total_centavos: number;
  rider_id: string | null;
  delivery_date: string | null;
  partners: { store_name: string; barangay: string | null; routes: { name: string } | null } | null;
};
const COLUMNS = "id, order_no, status, total_centavos, rider_id, delivery_date, partners(store_name, barangay, routes(name))";

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function OrderLine({ o }: { o: Row }) {
  return (
    <li>
      <Link href={`/admin/orders/${o.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200 active:bg-slate-50">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{o.partners?.store_name}</p>
          <p className="text-sm text-slate-500">
            {o.order_no}
            {o.partners?.routes?.name ? ` · ${o.partners.routes.name}` : ""}
            {o.partners?.barangay ? ` · ${o.partners.barangay}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <OrderStatusBadge status={o.status} />
          <p className="mt-1 text-base font-semibold">{formatPeso(o.total_centavos)}</p>
        </div>
      </Link>
    </li>
  );
}

/** Office view: orders that still need a rider, and each rider's list for a day. */
export default async function DeliveriesBoard({ searchParams }: PageProps<"/admin/deliveries">) {
  const { date: raw } = await searchParams;
  const today = todayPH();
  const date = isIsoDate(raw) ? raw : today;
  const supabase = await createClient();
  const [{ data: unassigned }, { data: forDay }, { data: riders }] = await Promise.all([
    supabase.from("orders").select(COLUMNS).in("status", ["confirmed", "packed"]).is("rider_id", null).order("created_at"),
    supabase.from("orders").select(COLUMNS).eq("delivery_date", date).neq("status", "cancelled").order("order_no"),
    supabase.from("profiles").select("id, full_name").eq("role", "staff"),
  ]);
  const riderName = new Map(((riders ?? []) as { id: string; full_name: string }[]).map((r) => [r.id, r.full_name]));
  const day = (forDay ?? []) as unknown as Row[];
  const byRider = new Map<string, Row[]>();
  for (const o of day) {
    const k = o.rider_id ?? "";
    byRider.set(k, [...(byRider.get(k) ?? []), o]);
  }

  return (
    <>
      <PageTitle subtitle="Assign riders and follow today's deliveries">Deliveries</PageTitle>

      <Section title={`Needs a rider (${(unassigned ?? []).length})`}>
        {(unassigned ?? []).length === 0 ? (
          <Empty>Every confirmed order has a rider.</Empty>
        ) : (
          <ul className="space-y-2">
            {((unassigned ?? []) as unknown as Row[]).map((o) => (
              <OrderLine key={o.id} o={o} />
            ))}
          </ul>
        )}
      </Section>

      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href={`/admin/deliveries?date=${addDays(date, -1)}`} className="flex min-h-12 items-center rounded-xl px-3 text-base font-medium text-brand-700 ring-1 ring-slate-300" aria-label="Previous day">
          ←
        </Link>
        <form method="get" className="flex flex-1 items-center gap-2">
          <input
            type="date"
            name="date"
            defaultValue={date}
            aria-label="Delivery date"
            className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base"
          />
          <button type="submit" className="min-h-12 rounded-xl bg-brand-600 px-4 text-base font-semibold text-white">
            Show
          </button>
        </form>
        <Link href={`/admin/deliveries?date=${addDays(date, 1)}`} className="flex min-h-12 items-center rounded-xl px-3 text-base font-medium text-brand-700 ring-1 ring-slate-300" aria-label="Next day">
          →
        </Link>
      </div>

      <h2 className="mb-3 text-lg font-semibold">{date === today ? "Today" : formatDate(date)}</h2>
      {day.length === 0 ? <Empty>No deliveries on this day.</Empty> : null}
      {[...byRider.entries()].map(([riderId, orders]) => {
        const delivered = orders.filter((o) => o.status === "delivered").length;
        return (
          <Section key={riderId || "none"} title={`${riderName.get(riderId) ?? "No rider"} — ${delivered} of ${orders.length} delivered`}>
            <ul className="space-y-2">
              {orders.map((o) => (
                <OrderLine key={o.id} o={o} />
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
