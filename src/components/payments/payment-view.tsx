import Link from "next/link";
import { Badge, Card, Detail } from "@/components/bits";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { PAYMENT_METHOD, PAYMENT_SOURCE, PAYMENT_STATUS, PAYMENT_STATUS_TONE, type PaymentStatus } from "@/lib/labels";
import type { PaymentRow } from "@/lib/payments/data";
import { LogoWide } from "@/components/brand";

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_STATUS_TONE[status]}>{PAYMENT_STATUS[status]}</Badge>;
}

export function PaymentListItem({ payment, href, showStore = false }: { payment: PaymentRow; href: string; showStore?: boolean }) {
  return (
    <li>
      <Link href={href} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50" data-testid="payment-item">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {showStore ? <p className="truncate text-lg font-semibold">{payment.partners?.store_name}</p> : null}
            <p className={showStore ? "text-base text-slate-600" : "text-lg font-semibold"}>
              {PAYMENT_METHOD[payment.method]} · {payment.receipt_no}
            </p>
            <p className="text-sm text-slate-500">
              {formatDateTime(payment.paid_at)} · {PAYMENT_SOURCE[payment.source]}
              {payment.gcash_ref_no ? ` · Ref ${payment.gcash_ref_no}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <PaymentStatusBadge status={payment.status} />
            <p className="mt-2 text-lg font-bold">{formatPeso(payment.amount_centavos)}</p>
          </div>
        </div>
      </Link>
    </li>
  );
}

/**
 * Digital receipt for one payment. Clean enough to screenshot or "Save as PDF" and send on
 * Messenger. A GCash payment still waiting for checking is clearly marked as not yet received.
 */
export function Receipt({
  payment,
  correction,
  orderHref,
  proofUrl,
}: {
  payment: PaymentRow;
  correction: { entry_date: string; description: string } | null;
  orderHref?: string | null;
  proofUrl?: string | null;
}) {
  const p = payment;
  // Who took the money: the rider / collector, or admin at the office. (A GCash the store sent itself has no one.)
  const receivedBy = p.collector?.full_name ?? (p.source === "office" ? p.recorder?.full_name : null);
  return (
    <Card className="print:shadow-none print:ring-0">
      <div className="mb-3 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <LogoWide height={32} className="mb-1" />
          <p className="text-sm text-slate-500">Payment receipt</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold" data-testid="receipt-no">{p.receipt_no}</p>
          <PaymentStatusBadge status={p.status} />
        </div>
      </div>

      <p className="text-sm text-slate-500">Amount</p>
      <p className={`text-3xl font-bold ${p.status === "rejected" || correction ? "text-slate-400 line-through" : ""}`} data-testid="receipt-amount">
        {formatPeso(p.amount_centavos)}
      </p>

      {p.status === "pending_verification" ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900 ring-1 ring-amber-200">
          Not yet received. LOFROST will check this GCash payment; your balance goes down once it is checked.
        </p>
      ) : null}
      {p.status === "rejected" ? (
        <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-base text-red-900 ring-1 ring-red-200" data-testid="rejection">
          Not accepted: {p.rejection_reason}
        </p>
      ) : null}
      {correction ? (
        <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-base text-red-900 ring-1 ring-red-200">
          Cancelled on {formatDate(correction.entry_date)} — {correction.description}
        </p>
      ) : null}

      <dl className="mt-3 divide-y divide-slate-100">
        <Detail label="Store">
          {p.partners?.store_name}
          {p.partners?.owner_name ? <span className="text-slate-500"> · {p.partners.owner_name}</span> : null}
        </Detail>
        <Detail label="Paid">{formatDateTime(p.paid_at)}</Detail>
        <Detail label="Paid by">
          {PAYMENT_METHOD[p.method]}
          {p.gcash_ref_no ? ` · Ref no. ${p.gcash_ref_no}` : ""}
        </Detail>
        <Detail label="Where">
          {PAYMENT_SOURCE[p.source]}
          {p.orders ? (
            <>
              {" · order "}
              {orderHref ? (
                <Link href={orderHref} className="text-brand-700 underline">
                  {p.orders.order_no}
                </Link>
              ) : (
                p.orders.order_no
              )}
            </>
          ) : null}
        </Detail>
        {receivedBy ? <Detail label="Received by">{receivedBy}</Detail> : null}
        {p.method === "gcash" && p.verified_at ? (
          <Detail label="Checked">
            {formatDateTime(p.verified_at)}
            {p.verifier ? ` by ${p.verifier.full_name}` : ""}
          </Detail>
        ) : null}
        {p.notes ? <Detail label="Notes">{p.notes}</Detail> : null}
      </dl>

      {proofUrl ? (
        <a href={proofUrl} target="_blank" rel="noreferrer" className="mt-3 block print:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
          <img src={proofUrl} alt="GCash screenshot" className="max-h-[32rem] w-full rounded-xl object-contain ring-1 ring-slate-200" />
        </a>
      ) : null}
    </Card>
  );
}
