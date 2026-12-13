import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Card, LinkButton, Section } from "@/components/bits";
import { CancelOrderForm } from "@/components/order/cancel-order-form";
import { ClearCart } from "@/components/order/clear-cart";
import { OrderItems, OrderStatusBadge, OrderSteps } from "@/components/order/order-view";
import { DeliveryProof } from "@/components/delivery/delivery-proof";
import { getOrder } from "@/lib/orders/data";
import { getDeliveryAndPayments } from "@/lib/delivery/data";
import { createClient } from "@/lib/supabase/server";
import { cartStorageKey } from "@/lib/cart";
import { formatDate, formatDateTime, todayPH } from "@/lib/dates";
import { AssignRiderForm, EditItemsForm, StepButton } from "./order-actions";

export const metadata = { title: "Order · LOFROST" };

export default async function AdminOrderDetail({ params, searchParams }: PageProps<"/admin/orders/[id]">) {
  const [{ id }, { placed, delivered }] = await Promise.all([params, searchParams]);
  const order = /^[0-9a-f-]{36}$/i.test(id) ? await getOrder(id) : null;
  if (!order) notFound();

  const supabase = await createClient();
  const [{ data: riders }, proof] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "staff").eq("is_active", true).order("full_name"),
    order.status === "delivered" ? getDeliveryAndPayments(order.id) : Promise.resolve(null),
  ]);
  const riderList = (riders ?? []) as { id: string; full_name: string }[];
  const riderName = order.rider_id ? (riderList.find((r) => r.id === order.rider_id)?.full_name ?? "Rider") : null;
  const today = todayPH();
  const s = order.status;
  const canEditItems = s === "pending" || s === "confirmed";
  const canAssign = s === "confirmed" || s === "packed" || s === "out_for_delivery";
  const canCancel = s !== "delivered" && s !== "cancelled";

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
      {delivered ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
          Delivery saved.
        </p>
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

      {riderName ? (
        <Card className="mb-6">
          <p className="text-base">
            Rider: <span className="font-semibold">{riderName}</span>
            {order.delivery_date ? ` · Delivery ${formatDate(order.delivery_date)}` : ""}
          </p>
        </Card>
      ) : null}

      {/* Next step for this status */}
      {s === "pending" ? (
        <Section title="Next step">
          <StepButton orderId={order.id} step="confirm" label="Confirm order" pendingText="Confirming…" idempotencyKey={randomUUID()} />
        </Section>
      ) : null}
      {s === "confirmed" ? (
        <Section title="Next step">
          <StepButton orderId={order.id} step="pack" label="Mark as packed" pendingText="Saving…" idempotencyKey={randomUUID()} />
        </Section>
      ) : null}
      {s === "packed" ? (
        <Section title="Next step">
          <StepButton
            orderId={order.id}
            step="dispatch"
            label="Send out for delivery"
            pendingText="Taking stock out…"
            idempotencyKey={randomUUID()}
            disabled={!order.rider_id}
            hint={order.rider_id ? "Takes the items out of warehouse stock." : "Assign a rider first."}
          />
        </Section>
      ) : null}
      {s === "out_for_delivery" ? (
        <Section title="Next step">
          <p className="mb-3 text-base text-slate-600">The rider records the delivery and payment on their phone.</p>
          <LinkButton href={`/admin/orders/${order.id}/deliver`} variant="secondary" className="w-full">
            Record delivery for the rider
          </LinkButton>
        </Section>
      ) : null}

      {canAssign ? (
        <Section title="Rider and delivery date">
          <Card>
            <AssignRiderForm
              orderId={order.id}
              riders={riderList}
              riderId={order.rider_id}
              deliveryDate={order.delivery_date}
              today={today}
              idempotencyKey={randomUUID()}
            />
          </Card>
        </Section>
      ) : null}

      {proof ? (
        <Section title="Delivery">
          <DeliveryProof delivery={proof.delivery} payments={proof.payments} riderName={riderName} showPhoto receiptHref={(pid) => `/admin/payments/${pid}`} />
        </Section>
      ) : null}

      <Section title="Status">
        <OrderSteps order={order} />
      </Section>

      <Section title="Items">
        <OrderItems order={order} />
        {order.notes ? <p className="mt-3 text-base text-slate-700">Note from partner: {order.notes}</p> : null}
      </Section>

      {canEditItems ? (
        <section className="mb-8">
          <details className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-brand-700">
              Change quantities (e.g. out of stock)
            </summary>
            <div className="mt-3">
              <EditItemsForm orderId={order.id} items={order.order_items} idempotencyKey={randomUUID()} />
            </div>
          </details>
        </section>
      ) : null}

      {canCancel ? (
        <section className="mb-8">
          <CancelOrderForm
            orderId={order.id}
            idempotencyKey={randomUUID()}
            reasonRequired={s !== "pending"}
            warning={s === "out_for_delivery" ? "The items will be put back into warehouse stock." : undefined}
          />
        </section>
      ) : null}
    </>
  );
}
