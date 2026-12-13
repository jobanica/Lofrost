import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/payments/print-button";
import { Receipt } from "@/components/payments/payment-view";
import { getPayment, getPaymentCorrection } from "@/lib/payments/data";
import { signedUrls } from "@/lib/storage";

export const metadata = { title: "Receipt · LOFROST" };

export default async function PartnerReceiptPage({ params, searchParams }: PageProps<"/partner/payments/[id]">) {
  const [{ id }, { sent }] = await Promise.all([params, searchParams]);
  // RLS returns only this store's own payments.
  const payment = /^[0-9a-f-]{36}$/i.test(id) ? await getPayment(id) : null;
  if (!payment) notFound();
  const [correction, urls] = await Promise.all([
    getPaymentCorrection(payment.id),
    payment.proof_photo_path ? signedUrls("payment-proofs", [payment.proof_photo_path]) : Promise.resolve({} as Record<string, string>),
  ]);
  return (
    <>
      <Link href="/partner/payments" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700 print:hidden">
        ← Payments
      </Link>
      {sent ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200 print:hidden">
          Sent! LOFROST will check your GCash payment.
        </p>
      ) : null}
      <div className="space-y-4">
        <Receipt
          payment={payment}
          correction={correction}
          orderHref={payment.order_id ? `/partner/orders/${payment.order_id}` : null}
          proofUrl={payment.proof_photo_path ? urls[payment.proof_photo_path] : null}
        />
        {payment.status === "verified" ? <PrintButton /> : null}
      </div>
    </>
  );
}
