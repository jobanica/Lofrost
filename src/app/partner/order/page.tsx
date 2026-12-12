import { PageTitle } from "@/components/app-shell";
import { OrderBuilder } from "@/components/order/order-builder";
import { getCatalog, getLastOrderCart, getMyStore } from "@/lib/orders/data";
import { cartStorageKey } from "@/lib/cart";
import { StoreNotReady } from "../no-store";

export const metadata = { title: "Place order · LOFROST" };

export default async function PartnerOrderPage({ searchParams }: PageProps<"/partner/order">) {
  const store = await getMyStore();
  if (!store || store.status !== "active") {
    return (
      <>
        <PageTitle>Place order</PageTitle>
        <StoreNotReady store={store} />
      </>
    );
  }

  const { again } = await searchParams;
  const { items, error } = await getCatalog();
  const last = again ? await getLastOrderCart(store.id, items) : null;

  let notice: string | undefined;
  if (again && !last) notice = "You have no previous order yet. Choose your items below.";
  else if (last) {
    notice = `Same items as your last order (${last.orderNo}). Change anything you need, then tap Place order.`;
    if (last.unavailable.length > 0) notice += ` Not available any more: ${last.unavailable.join(", ")}.`;
  }

  return (
    <>
      <PageTitle>Place order</PageTitle>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      <OrderBuilder
        // A new key resets the screen when switching between "order again" and a normal order.
        key={last ? "again" : "cart"}
        catalog={items}
        storageKey={cartStorageKey("partner", store.id)}
        initialCart={last?.cart ?? null}
        notice={notice}
      />
    </>
  );
}
