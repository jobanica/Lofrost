import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Section } from "@/components/bits";
import { CancelOrderForm } from "@/components/order/cancel-order-form";
import { ClearCart } from "@/components/order/clear-cart";
import { OrderItems, OrderStatusBadge, OrderSteps } from "@/components/order/order-view";
import { getOrder } from "@/lib/orders/data";
import { cartStorageKey } from "@/lib/cart";
import { formatDateTime } from "@/lib/dates";

export const metadata = { title: "Order · LOFROST" };

export default async function AdminOrderDetail({ params, searchParams }: PageProps<"/admin/orders/[id]">) {
  const [{ id }, { placed }] = await Promise.all([params, searchParams]);
  const order = /^[0-9a-f-]{36}$/i.test(id) ? await getOrder(id) : null;
  if (!order) notFound();

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← All orders
      </Link>
      {placed ? (
        <>
          <ClearCart storageKey={cartStorageKey("admin", order.partner_id)} />
          <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
            Order saved for {order.partners?.store_name}.
          </p>
        </>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <PageTitle
          subtitle={
            <>
              <Link href={`/admin/partners/${order.partner_id}`} className="font-medium text-brand-700 underline">
                {order.partners?.store_name}
              </Link>
              <br />
              {formatDateTime(order.created_at)} · {order.source === "admin_encoded" ? "Encoded by admin" : "From partner app"}
            </>
          }
        >
          Order {order.order_no}
        </PageTitle>
        <OrderStatusBadge status={order.status} />
      </div>

      <Section title="Status">
        <OrderSteps order={order} />
      </Section>

      <Section title="Items">
        <OrderItems order={order} />
        {order.notes ? <p className="mt-3 text-base text-slate-700">Note from partner: {order.notes}</p> : null}
      </Section>

      {order.status === "pending" ? (
        <section className="mb-8">
          <CancelOrderForm orderId={order.id} idempotencyKey={randomUUID()} />
        </section>
      ) : null}
      <p className="text-sm text-slate-500">Confirming, packing and delivery come in Phase 5.</p>
    </>
  );
}
