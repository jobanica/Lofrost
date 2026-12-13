import { PageTitle } from "@/components/app-shell";
import { Empty, FilterTabs, LinkButton } from "@/components/bits";
import { OrderListHeader, OrderListItem } from "@/components/order/order-view";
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
      <FilterTabs items={chips} label="Filter by status" />
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      {orders.length === 0 && !error ? (
        <Empty>No orders{status ? ` with status “${ORDER_STATUS[status]}”` : ""}.</Empty>
      ) : (
        <>
          <OrderListHeader showStore />
          <ul className="space-y-3 xl:space-y-2">
            {orders.map((o) => (
              <OrderListItem key={o.id} order={o} href={`/admin/orders/${o.id}`} showStore />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
