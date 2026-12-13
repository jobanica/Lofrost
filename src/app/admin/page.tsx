import Link from "next/link";
import { PageTitle, ComingSoon } from "@/components/app-shell";
import { getStockLevels } from "@/lib/inventory/data";
import { countPendingGcash } from "@/lib/payments/data";

export const metadata = { title: "Dashboard · LOFROST" };

const LINKS = [
  { href: "/admin/orders", label: "Orders", hint: "Confirm, pack, send out, encode" },
  { href: "/admin/deliveries", label: "Deliveries", hint: "Assign riders, today's list" },
  { href: "/admin/payments", label: "Payments", hint: "Check GCash, record payments" },
  { href: "/admin/collections", label: "Collections", hint: "Today's list per collector" },
  { href: "/admin/remittances", label: "Remittances", hint: "Count cash from staff" },
  { href: "/admin/partners", label: "Partners", hint: "Stores, schedules, special prices" },
  { href: "/admin/products", label: "Products", hint: "Catalog, prices and costs" },
  { href: "/admin/inventory", label: "Inventory", hint: "Stock in, adjust, movement log" },
  { href: "/admin/machines", label: "Machines", hint: "Deploy, pull out, maintenance" },
  { href: "/admin/routes", label: "Routes", hint: "Delivery areas" },
  { href: "/admin/users", label: "Users", hint: "Logins and PINs" },
];

export default async function AdminHome() {
  const [{ levels }, pendingGcash] = await Promise.all([getStockLevels(), countPendingGcash()]);
  const low = levels.filter((s) => s.is_low && s.is_active);
  return (
    <>
      <PageTitle>Dashboard</PageTitle>
      {pendingGcash > 0 ? (
        <Link
          href="/admin/payments"
          className="mb-5 block rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-300 active:bg-amber-100"
          data-testid="gcash-alert"
        >
          <p className="text-lg font-semibold">
            {pendingGcash} GCash {pendingGcash === 1 ? "payment" : "payments"} to check
          </p>
          <p className="text-base">The store&apos;s balance goes down after you check it.</p>
        </Link>
      ) : null}
      {low.length > 0 ? (
        <Link
          href="/admin/inventory"
          className="mb-5 block rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-300 active:bg-amber-100"
          data-testid="low-stock-alert"
        >
          <p className="text-lg font-semibold">
            {low.length} {low.length === 1 ? "product is" : "products are"} low on stock
          </p>
          <p className="text-base">{low.map((s) => `${s.name} (${s.qty_on_hand} ${s.unit})`).join(", ")}</p>
        </Link>
      ) : null}
      <div className="mb-6 grid grid-cols-2 gap-3">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
            <p className="text-lg font-semibold text-brand-700">{l.label}</p>
            <p className="text-sm text-slate-500">{l.hint}</p>
          </Link>
        ))}
      </div>
      <ComingSoon phase={8}>Today&apos;s orders, deliveries, collections and reports.</ComingSoon>
    </>
  );
}
