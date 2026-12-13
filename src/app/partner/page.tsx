import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Card, IconBadge, LinkButton, Section } from "@/components/bits";
import { OrderListHeader, OrderListItem } from "@/components/order/order-view";
import { getCurrentUser } from "@/lib/auth/session";
import { getMyStore, listOrders } from "@/lib/orders/data";
import { getBalanceSummary } from "@/lib/payments/data";
import { formatPeso } from "@/lib/money";
import { StoreNotReady } from "./no-store";
import { InstallPrompt } from "@/components/pwa/install-prompt";

export const metadata = { title: "Home · LOFROST" };

export default async function PartnerHome() {
  const [user, store] = await Promise.all([getCurrentUser(), getMyStore()]);
  const firstName = user?.fullName.split(" ")[0];
  if (!store) {
    return (
      <>
        <PageTitle>Hi, {firstName}!</PageTitle>
        <StoreNotReady store={null} />
      </>
    );
  }

  const [{ balance, pendingGcash }, { orders }] = await Promise.all([
    getBalanceSummary(store.id),
    listOrders({ partnerId: store.id, limit: 10 }),
  ]);
  const lastOrder = orders.find((o) => o.status !== "cancelled");
  const recent = orders.slice(0, 3);

  return (
    <>
      <PageTitle subtitle={store.store_name}>Hi, {firstName}!</PageTitle>
      <InstallPrompt />

      <div className="mb-5 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-100">
        <div className="flex items-center gap-3">
          <IconBadge icon="wallet" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-600">{balance < 0 ? "Advance payment (credit)" : "Unpaid balance"}</p>
            <p className="text-3xl font-extrabold tracking-tight" data-testid="balance">{formatPeso(Math.abs(balance))}</p>
          </div>
        </div>
        {pendingGcash > 0 ? (
          <p className="mt-1 text-base text-amber-800">{formatPeso(pendingGcash)} sent by GCash, waiting for LOFROST to check.</p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <LinkButton href="/partner/pay" variant="secondary">
            Pay with GCash
          </LinkButton>
          <LinkButton href="/partner/statement" variant="secondary">
            Statement
          </LinkButton>
        </div>
      </div>

      {store.status === "active" ? (
        <div className="mb-8 space-y-3">
          <LinkButton href="/partner/order" className="min-h-14 w-full text-lg">
            Place order
          </LinkButton>
          {lastOrder ? (
            <Card>
              <p className="text-base font-semibold">Order again</p>
              <p className="mb-3 text-base text-slate-600">
                Same as your last order ({lastOrder.order_no}):{" "}
                {lastOrder.order_items.map((i) => `${i.qty} ${i.product_name}`).join(", ")}
              </p>
              <LinkButton href="/partner/order?again=1" variant="secondary" className="w-full">
                Order again
              </LinkButton>
            </Card>
          ) : null}
        </div>
      ) : (
        <div className="mb-8">
          <StoreNotReady store={store} />
        </div>
      )}

      <Section
        title="My orders"
        action={
          orders.length > 0 ? (
            <Link href="/partner/orders" className="text-base font-medium text-brand-700 underline">
              See all
            </Link>
          ) : null
        }
      >
        {recent.length === 0 ? (
          <p className="text-base text-slate-600">No orders yet.</p>
        ) : (
          <>
            <OrderListHeader />
            <ul className="space-y-3 xl:space-y-2">
              {recent.map((o) => (
                <OrderListItem key={o.id} order={o} href={`/partner/orders/${o.id}`} />
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}
