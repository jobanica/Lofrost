import Link from "next/link";
import type { ReactNode } from "react";
import { PageTitle } from "@/components/app-shell";
import { IconBadge, StatTile } from "@/components/bits";
import { formatDate } from "@/lib/dates";
import { getStockLevels } from "@/lib/inventory/data";
import { formatPeso } from "@/lib/money";
import { getDashboard } from "@/lib/reports/data";

export const metadata = { title: "Dashboard · LOFROST" };

const LINKS = [
  { href: "/admin/orders", icon: "cart" as const, label: "Orders", hint: "Confirm, pack, send out, encode" },
  { href: "/admin/deliveries", icon: "truck" as const, label: "Deliveries", hint: "Assign riders, today's list" },
  { href: "/admin/payments", icon: "wallet" as const, label: "Payments", hint: "Check GCash, record payments" },
  { href: "/admin/collections", icon: "coins" as const, label: "Collections", hint: "Today's list per collector" },
  { href: "/admin/remittances", icon: "send" as const, label: "Remittances", hint: "Count cash from staff" },
  { href: "/admin/reports", icon: "chart" as const, label: "Reports", hint: "Unpaid, sales, premix, CSV" },
  { href: "/admin/partners", icon: "store" as const, label: "Partners", hint: "Stores, schedules, special prices" },
  { href: "/admin/products", icon: "box" as const, label: "Products", hint: "Catalog, prices and costs" },
  { href: "/admin/inventory", icon: "stock" as const, label: "Inventory", hint: "Stock in, adjust, movement log" },
  { href: "/admin/machines", icon: "machine" as const, label: "Machines", hint: "Deploy, pull out, maintenance" },
  { href: "/admin/routes", icon: "route" as const, label: "Routes", hint: "Delivery areas" },
  { href: "/admin/users", icon: "users" as const, label: "Users", hint: "Logins and PINs" },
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
            <StatTile icon="cart" href="/admin/orders" label="New orders to confirm" value={String(d.orders_to_confirm)} testId="today-orders">
              {plural(d.orders_placed_today, "order", "orders")} placed today
            </StatTile>
            <StatTile icon="truck" href="/admin/deliveries" label="Deliveries to do" value={String(d.deliveries_due)} testId="today-deliveries">
              {d.deliveries_late > 0 ? <span className="font-semibold text-red-700">{d.deliveries_late} late · </span> : null}
              {d.deliveries_done_today} delivered today
            </StatTile>
            <StatTile
              icon="coins"
              href="/admin/collections"
              label="Collections left"
              value={`${d.collections_left} of ${d.collections_due}`}
              testId="today-collections"
            >
              {formatPeso(d.collections_left_centavos)} still to collect · {formatPeso(d.collected_today_centavos)} collected
            </StatTile>
            <StatTile icon="cash" href="/admin/remittances" label="Cash expected from staff" value={formatPeso(d.cash_with_staff_centavos)} testId="today-cash">
              {d.staff_with_cash > 0 ? `With ${plural(d.staff_with_cash, "person", "people")}, not yet handed over` : "Nothing to hand over"}
            </StatTile>
            <StatTile icon="wallet" href="/admin/payments" label="GCash to check" value={String(d.gcash_pending)} testId="today-gcash">
              {formatPeso(d.gcash_pending_centavos)}
            </StatTile>
          </div>
        </section>
      ) : (
        <p className="mb-6 text-red-700">Could not load today&apos;s numbers. Reload the page to try again.</p>
      )}

      <h2 className="mb-3 text-lg font-semibold">Go to</h2>
      <div className="mb-6 grid grid-cols-2 gap-3">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="flex flex-col items-start gap-2 rounded-2xl bg-white p-4 sm:flex-row sm:gap-3 shadow-sm ring-1 ring-slate-200 active:bg-slate-50 lg:hover:ring-brand-300"
          >
            <IconBadge icon={l.icon} />
            <span className="min-w-0">
              <span className="block text-base font-semibold text-brand-700">{l.label}</span>
              <span className="block text-sm text-slate-500">{l.hint}</span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
