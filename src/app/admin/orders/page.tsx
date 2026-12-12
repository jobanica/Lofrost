import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, LinkButton } from "@/components/bits";
import { OrderListItem } from "@/components/order/order-view";
import { listOrders } from "@/lib/orders/data";
import { keysOf, ORDER_STATUS, type OrderStatus } from "@/lib/labels";

export const metadata = { title: "Orders · LOFROST" };

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const { status: raw } = await searchParams;
  const status = keysOf(ORDER_STATUS).includes(raw as OrderStatus) ? (raw as OrderStatus) : undefined;
  const { orders, error } = await listOrders({ status, limit: 100 });

  const chips: { label: string; href: string; active: boolean }[] = [
    { label: "All", href: "/admin/orders", active: !status },
    ...keysOf(ORDER_STATUS).map((s) => ({ label: ORDER_STATUS[s], href: `/admin/orders?status=${s}`, active: status === s })),
  ];

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle="Newest first (last 100)">Orders</PageTitle>
        <LinkButton href="/admin/orders/new">+ Encode</LinkButton>
      </div>
      <nav className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Filter by status">
        {chips.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            aria-current={c.active ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-base font-medium ring-1 ${
              c.active ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"
            }`}
          >
            {c.label}
          </Link>
        ))}
      </nav>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      {orders.length === 0 && !error ? (
        <Empty>No orders{status ? ` with status “${ORDER_STATUS[status]}”` : ""}.</Empty>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <OrderListItem key={o.id} order={o} href={`/admin/orders/${o.id}`} showStore />
          ))}
        </ul>
      )}
    </>
  );
}
