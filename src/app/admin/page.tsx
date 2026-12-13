import Link from "next/link";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app-shell";
import { formatDate } from "@/lib/dates";
import { getStockLevels } from "@/lib/inventory/data";
import { formatPeso } from "@/lib/money";
import { getDashboard } from "@/lib/reports/data";

export const metadata = { title: "Dashboard · LOFROST" };

const LINKS = [
  { href: "/admin/orders", label: "Orders", hint: "Confirm, pack, send out, encode" },
  { href: "/admin/deliveries", label: "Deliveries", hint: "Assign riders, today's list" },
  { href: "/admin/payments", label: "Payments", hint: "Check GCash, record payments" },
  { href: "/admin/collections", label: "Collections", hint: "Today's list per collector" },
  { href: "/admin/remittances", label: "Remittances", hint: "Count cash from staff" },
  { href: "/admin/reports", label: "Reports", hint: "Unpaid, sales, premix, CSV" },
  { href: "/admin/partners", label: "Partners", hint: "Stores, schedules, special prices" },
  { href: "/admin/products", label: "Products", hint: "Catalog, prices and costs" },
  { href: "/admin/inventory", label: "Inventory", hint: "Stock in, adjust, movement log" },
  { href: "/admin/machines", label: "Machines", hint: "Deploy, pull out, maintenance" },
  { href: "/admin/routes", label: "Routes", hint: "Delivery areas" },
  { href: "/admin/users", label: "Users", hint: "Logins and PINs" },
];

function Alert({ href, testId, title, children }: { href: string; testId: string; title: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="mb-3 block rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-300 active:bg-amber-100"
      data-testid={testId}
    >
      <p className="text-lg font-semibold">{title}</p>
      <p className="text-base">{children}</p>
    </Link>
  );
}

/** One "today" tile: a big number with a short line under it. */
function Tile({ href, label, value, testId, children }: { href: string; label: string; value: string; testId: string; children?: ReactNode }) {
  return (
    <Link href={href} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50" data-testid={testId}>
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="text-2xl font-bold text-slate-900">{value}</p>
      {children ? <div className="mt-1 text-sm text-slate-600">{children}</div> : null}
    </Link>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function AdminHome() {
  const [{ levels }, d] = await Promise.all([getStockLevels(), getDashboard()]);
  const low = levels.filter((s) => s.is_low && s.is_active);
  return (
    <>
      <PageTitle subtitle={d ? `Today, ${formatDate(d.date)}` : undefined}>Dashboard</PageTitle>

      {d && d.gcash_pending > 0 ? (
        <Alert href="/admin/payments" testId="gcash-alert" title={`${plural(d.gcash_pending, "GCash payment", "GCash payments")} to check`}>
          {formatPeso(d.gcash_pending_centavos)} in all. The store&apos;s balance goes down after you check it.
        </Alert>
      ) : null}
      {low.length > 0 ? (
        <Alert
          href="/admin/inventory"
          testId="low-stock-alert"
          title={`${low.length} ${low.length === 1 ? "product is" : "products are"} low on stock`}
        >
          {low.map((s) => `${s.name} (${s.qty_on_hand} ${s.unit})`).join(", ")}
        </Alert>
      ) : null}
      {d && d.inactive_partners > 0 ? (
        <Alert
          href="/admin/reports/inactive"
          testId="inactive-alert"
          title={`${plural(d.inactive_partners, "store has", "stores have")} not ordered in ${d.inactive_partner_days} days`}
        >
          See who, and give them a call.
        </Alert>
      ) : null}

      {d ? (
        <section className="mb-6 mt-2">
          <h2 className="mb-3 text-lg font-semibold">Today</h2>
          <div className="grid grid-cols-2 gap-3">
            <Tile href="/admin/orders" label="New orders to confirm" value={String(d.orders_to_confirm)} testId="today-orders">
              {plural(d.orders_placed_today, "order", "orders")} placed today
            </Tile>
            <Tile href="/admin/deliveries" label="Deliveries to do" value={String(d.deliveries_due)} testId="today-deliveries">
              {d.deliveries_late > 0 ? <span className="font-semibold text-red-700">{d.deliveries_late} late · </span> : null}
              {d.deliveries_done_today} delivered today
            </Tile>
            <Tile
              href="/admin/collections"
              label="Collections left"
              value={`${d.collections_left} of ${d.collections_due}`}
              testId="today-collections"
            >
              {formatPeso(d.collections_left_centavos)} still to collect · {formatPeso(d.collected_today_centavos)} collected
            </Tile>
            <Tile href="/admin/remittances" label="Cash expected from staff" value={formatPeso(d.cash_with_staff_centavos)} testId="today-cash">
              {d.staff_with_cash > 0 ? `With ${plural(d.staff_with_cash, "person", "people")}, not yet handed over` : "Nothing to hand over"}
            </Tile>
            <Tile href="/admin/payments" label="GCash to check" value={String(d.gcash_pending)} testId="today-gcash">
              {formatPeso(d.gcash_pending_centavos)}
            </Tile>
          </div>
        </section>
      ) : (
        <p className="mb-6 text-red-700">Could not load today&apos;s numbers. Reload the page to try again.</p>
      )}

      <h2 className="mb-3 text-lg font-semibold">Go to</h2>
      <div className="mb-6 grid grid-cols-2 gap-3">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
            <p className="text-lg font-semibold text-brand-700">{l.label}</p>
            <p className="text-sm text-slate-500">{l.hint}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
