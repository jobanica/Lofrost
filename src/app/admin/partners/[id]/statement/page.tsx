import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { LinkButton } from "@/components/bits";
import { PrintButton } from "@/components/payments/print-button";
import { PeriodPicker, StatementView } from "@/components/payments/statement-view";
import { getStatement } from "@/lib/payments/data";
import { statementPeriod } from "@/lib/statement";
import { formatPeso } from "@/lib/money";
import { ReverseEntryForm } from "./reverse-form";

export const metadata = { title: "Statement · LOFROST" };

export default async function AdminStatementPage({ params, searchParams }: PageProps<"/admin/partners/[id]/statement">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const period = statementPeriod(query);
  const statement = await getStatement(id, period.from, period.to);
  if (!statement) notFound();

  return (
    <>
      <Link href={`/admin/partners/${id}`} className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700 print:hidden">
        ← {statement.store_name}
      </Link>
      {query.corrected ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200 print:hidden">
          Correction saved. The balance is updated.
        </p>
      ) : null}
      <div className="mb-4 flex items-start justify-between gap-3 print:hidden">
        <PageTitle subtitle={statement.store_name}>Statement</PageTitle>
        <LinkButton href={`/admin/payments/new?partner=${id}`}>+ Payment</LinkButton>
      </div>
      <PeriodPicker basePath={`/admin/partners/${id}/statement`} period={period} />
      <div className="space-y-4">
        <StatementView
          statement={statement}
          entryHref={(e) => (e.order_id ? `/admin/orders/${e.order_id}` : e.payment_id ? `/admin/payments/${e.payment_id}` : null)}
          entryAction={(e) =>
            e.entry_type !== "reversal" && !e.reversed ? (
              <ReverseEntryForm
                entryId={e.id}
                partnerId={id}
                amountText={formatPeso(Math.abs(e.amount_centavos))}
                period={period}
                idempotencyKey={randomUUID()}
              />
            ) : null
          }
        />
        <PrintButton />
      </div>
    </>
  );
}
