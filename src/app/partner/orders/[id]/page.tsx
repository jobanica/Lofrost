import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Section } from "@/components/bits";
import { CancelOrderForm } from "@/components/order/cancel-order-form";
import { ClearCart } from "@/components/order/clear-cart";
import { OrderItems, OrderStatusBadge, OrderSteps } from "@/components/order/order-view";
import { getOrder } from "@/lib/orders/data";
import { DeliveryProof } from "@/components/delivery/delivery-proof";
import { getDeliveryAndPayments } from "@/lib/delivery/data";
import { cartStorageKey } from "@/lib/cart";
import { formatDateTime } from "@/lib/dates";

export const metadata = { title: "Order · LOFROST" };

export default async function PartnerOrderDetail({ params, searchParams }: PageProps<"/partner/orders/[id]">) {
  const [{ id }, { placed }] = await Promise.all([params, searchParams]);
  // RLS returns only this partner's own orders.
  const order = /^[0-9a-f-]{36}$/i.test(id) ? await getOrder(id) : null;
  if (!order) notFound();
  const proof = order.status === "delivered" ? await getDeliveryAndPayments(order.id) : null;

  return (
    <>
      <Link href="/partner/orders" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← My orders
      </Link>
      {placed ? (
        <>
          <ClearCart storageKey={cartStorageKey("partner", order.partner_id)} />
          <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
            Thank you! Your order was sent to LOFROST.
          </p>
        </>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <PageTitle subtitle={`Ordered ${formatDateTime(order.created_at)}`}>Order {order.order_no}</PageTitle>
        <OrderStatusBadge status={order.status} />
      </div>

      <Section title="Status">
        <OrderSteps order={order} />
      </Section>

      {proof ? (
        <Section title="Delivery">
          <DeliveryProof delivery={proof.delivery} payments={proof.payments} showPhoto receiptHref={(pid) => `/partner/payments/${pid}`} />
        </Section>
      ) : null}

      <Section title="Items">
        <OrderItems order={order} />
        {order.notes ? <p className="mt-3 text-base text-slate-700">Note: {order.notes}</p> : null}
      </Section>

      {order.status === "pending" ? (
        <section className="mb-8">
          <p className="mb-3 text-base text-slate-600">You can cancel while the order is still Pending.</p>
          <CancelOrderForm orderId={order.id} idempotencyKey={randomUUID()} />
        </section>
      ) : null}
    </>
  );
}
