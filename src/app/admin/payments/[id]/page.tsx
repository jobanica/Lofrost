import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { LinkButton } from "@/components/bits";
import { PrintButton } from "@/components/payments/print-button";
import { Receipt } from "@/components/payments/payment-view";
import { getBalanceSummary, getPayment, getPaymentCorrection, listPayments } from "@/lib/payments/data";
import { signedUrls } from "@/lib/storage";
import { formatBalance, formatPeso } from "@/lib/money";
import { CheckGcashForms } from "./check-forms";

export const metadata = { title: "Payment · LOFROST" };

const MESSAGES: Record<string, string> = {
  verified: "GCash payment checked. The store's balance is updated.",
  rejected: "Payment rejected. The store can see the reason.",
};

export default async function AdminPaymentPage({ params, searchParams }: PageProps<"/admin/payments/[id]">) {
  const [{ id }, { saved, checked }] = await Promise.all([params, searchParams]);
  const payment = /^[0-9a-f-]{36}$/i.test(id) ? await getPayment(id) : null;
  if (!payment) notFound();
  const isPending = payment.status === "pending_verification";
  const [correction, urls, summary, queue] = await Promise.all([
    getPaymentCorrection(payment.id),
    payment.proof_photo_path ? signedUrls("payment-proofs", [payment.proof_photo_path]) : Promise.resolve({} as Record<string, string>),
    getBalanceSummary(payment.partner_id),
    checked ? listPayments({ status: "pending_verification", oldestFirst: true, limit: 1 }) : Promise.resolve(null),
  ]);
  const next = queue?.payments[0];
  const message = saved ? "Payment saved." : typeof checked === "string" ? MESSAGES[checked] : undefined;

  return (
    <>
      <Link href="/admin/payments" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700 print:hidden">
        ← Payments
      </Link>
      {message ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200 print:hidden">
          {message}
        </p>
      ) : null}
      {next ? (
        <LinkButton href={`/admin/payments/${next.id}`} className="mb-4 w-full print:hidden">
          Next GCash to check →
        </LinkButton>
      ) : null}
      <div className="print:hidden">
        <PageTitle subtitle={payment.partners?.store_name}>{isPending ? "Check GCash payment" : `Payment ${payment.receipt_no}`}</PageTitle>
      </div>

      {isPending ? (
        <div className="mb-5 space-y-2 rounded-2xl bg-amber-50 p-4 text-base text-amber-900 ring-1 ring-amber-200">
          <p>
            Open the LOFROST GCash and look for <span className="font-bold">{formatPeso(payment.amount_centavos)}</span> with reference no.{" "}
            <span className="font-bold" data-testid="check-ref">{payment.gcash_ref_no}</span>.
          </p>
        </div>
      ) : null}

      <div className="space-y-4">
        <Receipt
          payment={payment}
          correction={correction}
          orderHref={payment.order_id ? `/admin/orders/${payment.order_id}` : null}
          proofUrl={payment.proof_photo_path ? urls[payment.proof_photo_path] : null}
        />
        {isPending ? (
          <CheckGcashForms paymentId={payment.id} verifyKey={randomUUID()} rejectKey={randomUUID()} amountText={formatPeso(payment.amount_centavos)} />
        ) : null}
        <p className="text-base text-slate-700 print:hidden">
          Store balance now: <span className="font-semibold">{formatBalance(summary.balance)}</span> ·{" "}
          <Link href={`/admin/partners/${payment.partner_id}/statement`} className="text-brand-700 underline">
            Statement
          </Link>
        </p>
        {payment.status === "verified" ? <PrintButton /> : null}
      </div>
    </>
  );
}
