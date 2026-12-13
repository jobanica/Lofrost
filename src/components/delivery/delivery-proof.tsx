import Link from "next/link";
import { Badge, Card, Detail } from "@/components/bits";
import { signedUrls } from "@/lib/storage";
import { formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/labels";
import type { DeliveryRow, OrderPaymentRow } from "@/lib/delivery/data";

/** Who received it, when, where, the photo, and what was paid at delivery. */
export async function DeliveryProof({
  delivery,
  payments,
  riderName,
  showPhoto = false,
  receiptHref,
}: {
  delivery: DeliveryRow | null;
  payments: OrderPaymentRow[];
  riderName?: string | null;
  showPhoto?: boolean;
  /** Links each payment to its receipt page. */
  receiptHref?: (paymentId: string) => string;
}) {
  if (!delivery) return null;
  const urls = showPhoto ? await signedUrls("delivery-proofs", [delivery.photo_path]) : {};
  const photo = urls[delivery.photo_path];
  return (
    <Card>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
        <img src={photo} alt="Delivered items" className="mb-3 h-56 w-full rounded-xl object-cover" />
      ) : null}
      <dl className="divide-y divide-slate-100">
        <Detail label="Received by">{delivery.receiver_name}</Detail>
        <Detail label="Delivered">
          {formatDateTime(delivery.captured_at)}
          {riderName ? ` by ${riderName}` : ""}
        </Detail>
        {delivery.latitude !== null && delivery.longitude !== null ? (
          <Detail label="Location">
            <a
              href={`https://www.google.com/maps?q=${delivery.latitude},${delivery.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="text-brand-700 underline"
            >
              Open in Google Maps
            </a>
            {delivery.gps_accuracy_m !== null ? ` (±${Math.round(Number(delivery.gps_accuracy_m))} m)` : ""}
          </Detail>
        ) : null}
        <Detail label="Paid at delivery">
          {payments.length === 0 ? (
            "Not paid — added to the balance"
          ) : (
            <ul className="space-y-1">
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2" data-testid="delivery-payment">
                  <span className="font-semibold">{formatPeso(p.amount_centavos)}</span>
                  <span>{PAYMENT_METHOD[p.method]}</span>
                  {receiptHref ? (
                    <Link href={receiptHref(p.id)} className="text-sm text-brand-700 underline">
                      {p.receipt_no}
                    </Link>
                  ) : (
                    <span className="text-sm text-slate-500">{p.receipt_no}</span>
                  )}
                  {p.method === "gcash" ? (
                    <Badge tone={p.status === "verified" ? "green" : p.status === "rejected" ? "red" : "amber"}>{PAYMENT_STATUS[p.status]}</Badge>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Detail>
      </dl>
    </Card>
  );
}
