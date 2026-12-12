import Link from "next/link";
import { PageTitle, ComingSoon } from "@/components/app-shell";

export const metadata = { title: "Dashboard · LOFROST" };

const LINKS = [
  { href: "/admin/orders", label: "Orders", hint: "See orders, encode for a partner" },
  { href: "/admin/partners", label: "Partners", hint: "Stores, schedules, special prices" },
  { href: "/admin/products", label: "Products", hint: "Catalog, prices and costs" },
  { href: "/admin/machines", label: "Machines", hint: "Deploy, pull out, maintenance" },
  { href: "/admin/routes", label: "Routes", hint: "Delivery areas" },
  { href: "/admin/users", label: "Users", hint: "Logins and PINs" },
];

export default function AdminHome() {
  return (
    <>
      <PageTitle>Dashboard</PageTitle>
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
