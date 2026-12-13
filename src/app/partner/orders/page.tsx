import { PageTitle } from "@/components/app-shell";
import { Empty, LinkButton } from "@/components/bits";
import { OrderListHeader, OrderListItem } from "@/components/order/order-view";
import { getMyStore, listOrders } from "@/lib/orders/data";
import { StoreNotReady } from "../no-store";

export const metadata = { title: "My orders · LOFROST" };

export default async function PartnerOrdersPage() {
  const store = await getMyStore();
  if (!store) {
    return (
      <>
        <PageTitle>My orders</PageTitle>
        <StoreNotReady store={null} />
      </>
    );
  }
  const { orders, error } = await listOrders({ partnerId: store.id, limit: 100 });
  return (
    <>
      <PageTitle>My orders</PageTitle>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      {orders.length === 0 && !error ? (
        <div className="space-y-4">
          <Empty>No orders yet.</Empty>
          {store.status === "active" ? <LinkButton href="/partner/order" className="w-full">Place order</LinkButton> : null}
        </div>
      ) : (
        <>
          <OrderListHeader />
          <ul className="space-y-3 xl:space-y-2">
            {orders.map((o) => (
              <OrderListItem key={o.id} order={o} href={`/partner/orders/${o.id}`} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
