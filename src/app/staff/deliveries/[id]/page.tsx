import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Section } from "@/components/bits";
import { DeliveryForm } from "@/components/delivery/delivery-form";
import { DeliveryProof } from "@/components/delivery/delivery-proof";
import { getBalances, getDeliveryAndPayments, getStop } from "@/lib/delivery/data";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { formatMobile } from "@/lib/phone";

export const metadata = { title: "Delivery · LOFROST" };

export default async function StaffDeliveryPage({ params, searchParams }: PageProps<"/staff/deliveries/[id]">) {
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  // RLS: a rider can only load orders assigned to them.
  const stop = /^[0-9a-f-]{36}$/i.test(id) ? await getStop(id) : null;
  if (!stop) notFound();
  const p = stop.partners;
  const [balances, proof] = await Promise.all([
    getBalances([stop.partner_id]),
    stop.status === "delivered" ? getDeliveryAndPayments(stop.id) : Promise.resolve(null),
  ]);
  const balance = balances.get(stop.partner_id)?.balance ?? 0;

  return (
    <>
      <Link href="/staff" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Deliveries
      </Link>
      {done ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
          Delivery saved. Thank you!
        </p>
      ) : null}
      <PageTitle subtitle={`${stop.order_no}${stop.delivery_date ? ` · ${formatDate(stop.delivery_date)}` : ""}`}>{p?.store_name}</PageTitle>

      <Card className="mb-6 space-y-3">
        <div>
          <p className="text-base font-semibold">{p?.owner_name}</p>
          <p className="text-base text-slate-700">
            {p?.address}
            {p?.barangay ? `, ${p.barangay}` : ""}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {p?.mobile ? (
            <a href={`tel:${p.mobile}`} className="flex min-h-12 items-center justify-center rounded-xl bg-white text-base font-semibold text-brand-700 ring-1 ring-brand-600">
              Call {formatMobile(p.mobile)}
            </a>
          ) : null}
          {p?.latitude != null && p?.longitude != null ? (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-12 items-center justify-center rounded-xl bg-white text-base font-semibold text-brand-700 ring-1 ring-brand-600"
            >
              Directions
            </a>
          ) : null}
        </div>
      </Card>

      <Section title="Items">
        <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {stop.order_items.map((i) => (
            <li key={i.id} className="flex items-start justify-between gap-3 p-4">
              <p className="text-base">
                <span className="text-lg font-bold">{i.qty}</span> {i.unit} · {i.product_name}
              </p>
              <p className="text-base font-semibold">{formatPeso(i.line_total_centavos)}</p>
            </li>
          ))}
          <li className="flex items-center justify-between p-4">
            <p className="text-lg font-bold">Order total</p>
            <p className="text-xl font-bold">{formatPeso(stop.total_centavos)}</p>
          </li>
        </ul>
        {stop.notes ? <p className="mt-3 text-base text-slate-700">Note from store: {stop.notes}</p> : null}
      </Section>

      {stop.status === "out_for_delivery" ? (
        <Section title="Record delivery">
          <DeliveryForm
            orderId={stop.id}
            partnerId={stop.partner_id}
            orderTotal={stop.total_centavos}
            balanceBefore={balance}
            idempotencyKey={randomUUID()}
          />
        </Section>
      ) : stop.status === "delivered" && proof ? (
        <Section title="Delivered">
          <DeliveryProof delivery={proof.delivery} payments={proof.payments} showPhoto />
          <p className="mt-3 text-base">
            Store balance now: <span className="font-bold">{formatPeso(Math.max(balance, 0))}</span>
          </p>
        </Section>
      ) : (
        <Card className="mb-8 bg-slate-50">
          <Badge tone="gray">{stop.status === "packed" ? "Packed" : "Not yet packed"}</Badge>
          <p className="mt-2 text-base">The office has not sent this order out yet. You can record the delivery once it is out for delivery.</p>
        </Card>
      )}
    </>
  );
}
