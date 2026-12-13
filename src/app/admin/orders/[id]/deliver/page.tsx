import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { DeliveryForm } from "@/components/delivery/delivery-form";
import { getBalances, getStop } from "@/lib/delivery/data";

export const metadata = { title: "Record delivery · LOFROST" };

/** Fallback for when the rider cannot record it on their own phone. */
export default async function AdminDeliverPage({ params }: PageProps<"/admin/orders/[id]/deliver">) {
  const { id } = await params;
  const stop = /^[0-9a-f-]{36}$/i.test(id) ? await getStop(id) : null;
  if (!stop) notFound();
  const balances = await getBalances([stop.partner_id]);

  return (
    <>
      <Link href={`/admin/orders/${stop.id}`} className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Order {stop.order_no}
      </Link>
      <PageTitle subtitle={stop.partners?.store_name}>Record delivery</PageTitle>
      {stop.status !== "out_for_delivery" ? (
        <p className="rounded-2xl bg-amber-50 p-5 text-base text-amber-900 ring-1 ring-amber-200">This order is not out for delivery.</p>
      ) : (
        <DeliveryForm
          orderId={stop.id}
          partnerId={stop.partner_id}
          orderTotal={stop.total_centavos}
          balanceBefore={balances.get(stop.partner_id)?.balance ?? 0}
          idempotencyKey={randomUUID()}
          storeName={stop.partners?.store_name ?? "Store"}
        />
      )}
    </>
  );
}
