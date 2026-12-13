import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { PrintButton } from "@/components/payments/print-button";
import { PeriodPicker, StatementView } from "@/components/payments/statement-view";
import { getMyStore } from "@/lib/orders/data";
import { getStatement } from "@/lib/payments/data";
import { statementPeriod } from "@/lib/statement";
import { StoreNotReady } from "../no-store";

export const metadata = { title: "Statement · LOFROST" };

export default async function PartnerStatementPage({ searchParams }: PageProps<"/partner/statement">) {
  const store = await getMyStore();
  if (!store) {
    return (
      <>
        <PageTitle>Statement</PageTitle>
        <StoreNotReady store={null} />
      </>
    );
  }
  const period = statementPeriod(await searchParams);
  const statement = await getStatement(store.id, period.from, period.to);
  return (
    <>
      <Link href="/partner/payments" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700 print:hidden">
        ← Payments
      </Link>
      <div className="print:hidden">
        <PageTitle subtitle="Your orders and payments, with the balance after each one.">Statement</PageTitle>
      </div>
      <PeriodPicker basePath="/partner/statement" period={period} />
      {statement ? (
        <div className="space-y-4">
          <StatementView
            statement={statement}
            entryHref={(e) =>
              e.order_id ? `/partner/orders/${e.order_id}` : e.payment_id ? `/partner/payments/${e.payment_id}` : null
            }
          />
          <PrintButton />
        </div>
      ) : (
        <p className="text-red-700">Could not load the statement. Please try again.</p>
      )}
    </>
  );
}
