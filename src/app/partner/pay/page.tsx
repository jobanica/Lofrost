import { randomUUID } from "node:crypto";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Card } from "@/components/bits";
import { getMyStore } from "@/lib/orders/data";
import { getBalanceSummary } from "@/lib/payments/data";
import { centavosToInput, formatBalance, formatPeso } from "@/lib/money";
import { StoreNotReady } from "../no-store";
import { GcashForm } from "./gcash-form";

export const metadata = { title: "Pay with GCash · LOFROST" };

export default async function PayPage() {
  const store = await getMyStore();
  if (!store) {
    return (
      <>
        <PageTitle>Pay with GCash</PageTitle>
        <StoreNotReady store={null} />
      </>
    );
  }
  const { balance, pendingGcash } = await getBalanceSummary(store.id);
  const toPay = balance - pendingGcash;
  return (
    <>
      <Link href="/partner/payments" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Payments
      </Link>
      <PageTitle subtitle="Send by GCash first, then tell us here.">Pay with GCash</PageTitle>
      <Card className="mb-5">
        <p className="text-base text-slate-600">Unpaid balance</p>
        <p className="text-3xl font-bold" data-testid="balance">{formatBalance(balance)}</p>
        {pendingGcash > 0 ? (
          <p className="mt-1 text-base text-amber-800">{formatPeso(pendingGcash)} already sent, waiting for LOFROST to check.</p>
        ) : null}
      </Card>
      <GcashForm partnerId={store.id} suggestedAmount={toPay > 0 ? centavosToInput(toPay) : ""} idempotencyKey={randomUUID()} />
      <p className="mt-4 text-sm text-slate-600">
        LOFROST checks every GCash payment. Your balance goes down once it is checked.
      </p>
    </>
  );
}
