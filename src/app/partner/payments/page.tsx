import { PageTitle } from "@/components/app-shell";
import { Card, Empty, LinkButton, Section } from "@/components/bits";
import { PaymentListItem } from "@/components/payments/payment-view";
import { getMyStore } from "@/lib/orders/data";
import { getBalanceSummary, listPayments } from "@/lib/payments/data";
import { formatBalance, formatPeso } from "@/lib/money";
import { StoreNotReady } from "../no-store";

export const metadata = { title: "Payments · LOFROST" };

export default async function PartnerPaymentsPage() {
  const store = await getMyStore();
  if (!store) {
    return (
      <>
        <PageTitle>Payments</PageTitle>
        <StoreNotReady store={null} />
      </>
    );
  }
  const [{ balance, pendingGcash }, { payments, error }] = await Promise.all([
    getBalanceSummary(store.id),
    listPayments({ partnerId: store.id, limit: 100 }),
  ]);
  return (
    <>
      <PageTitle>Payments</PageTitle>
      <Card className="mb-4">
        <p className="text-base text-slate-600">{balance < 0 ? "Advance payment (credit)" : "Unpaid balance"}</p>
        <p className="text-3xl font-bold" data-testid="balance">{formatBalance(balance).replace(" advance", "")}</p>
        {pendingGcash > 0 ? (
          <p className="mt-1 text-base text-amber-800" data-testid="pending-gcash">
            {formatPeso(pendingGcash)} sent by GCash, waiting for LOFROST to check.
          </p>
        ) : null}
      </Card>
      <div className="mb-8 grid grid-cols-2 gap-3">
        <LinkButton href="/partner/pay">Pay with GCash</LinkButton>
        <LinkButton href="/partner/statement" variant="secondary">
          Statement
        </LinkButton>
      </div>
      <Section title="Payment history">
        {error ? <p className="mb-4 text-red-700">{error}</p> : null}
        {payments.length === 0 && !error ? (
          <Empty>No payments yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {payments.map((p) => (
              <PaymentListItem key={p.id} payment={p} href={`/partner/payments/${p.id}`} />
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
