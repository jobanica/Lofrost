import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, LinkButton, Section } from "@/components/bits";
import { PaymentListItem } from "@/components/payments/payment-view";
import { listPayments } from "@/lib/payments/data";
import type { PaymentMethod, PaymentStatus } from "@/lib/labels";

export const metadata = { title: "Payments · LOFROST" };

const FILTERS: { key: string; label: string; status?: PaymentStatus; method?: PaymentMethod }[] = [
  { key: "", label: "All" },
  { key: "cash", label: "Cash", method: "cash" },
  { key: "gcash", label: "GCash", method: "gcash" },
  { key: "rejected", label: "Rejected", status: "rejected" },
];

export default async function AdminPaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  const { show } = await searchParams;
  const filter = FILTERS.find((f) => f.key === show) ?? FILTERS[0];
  const [pending, recent] = await Promise.all([
    listPayments({ status: "pending_verification", oldestFirst: true, limit: 200 }),
    listPayments({ status: filter.status, method: filter.method, limit: 100 }),
  ]);

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle="Check GCash, record payments">Payments</PageTitle>
        <LinkButton href="/admin/payments/new">+ Record</LinkButton>
      </div>

      <Section title={`GCash to check (${pending.payments.length})`}>
        {pending.payments.length === 0 ? (
          <Empty>No GCash payments waiting.</Empty>
        ) : (
          <ul className="space-y-3" data-testid="gcash-to-check">
            {pending.payments.map((p) => (
              <PaymentListItem key={p.id} payment={p} href={`/admin/payments/${p.id}`} showStore />
            ))}
          </ul>
        )}
      </Section>

      <Section title="All payments (last 100)">
        <nav className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Filter payments">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key ? `/admin/payments?show=${f.key}` : "/admin/payments"}
              aria-current={f === filter ? "page" : undefined}
              className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-base font-medium ring-1 ${
                f === filter ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"
              }`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        {recent.error ? <p className="mb-4 text-red-700">{recent.error}</p> : null}
        {recent.payments.length === 0 && !recent.error ? (
          <Empty>No payments yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {recent.payments.map((p) => (
              <PaymentListItem key={p.id} payment={p} href={`/admin/payments/${p.id}`} showStore />
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
