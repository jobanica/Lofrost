import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, LinkButton } from "@/components/bits";
import { listStockIns, stockInTotal } from "@/lib/inventory/data";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";

export const metadata = { title: "Deliveries · LOFROST" };

export default async function StockInListPage() {
  const stockIns = await listStockIns();
  return (
    <>
      <Link href="/admin/inventory" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Inventory
      </Link>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle="Supplier deliveries received">Deliveries</PageTitle>
        <LinkButton href="/admin/inventory/stock-in/new">+ Stock in</LinkButton>
      </div>
      {stockIns.length === 0 ? (
        <Empty>No deliveries recorded yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {stockIns.map((s) => (
            <li key={s.id}>
              <Link
                href={`/admin/inventory/stock-in/${s.id}`}
                className="flex items-start justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="text-lg font-semibold">{s.supplier_name}</p>
                  <p className="text-sm text-slate-500">
                    {formatDate(s.received_date)}
                    {s.reference_no ? ` · ${s.reference_no}` : ""} · {s.stock_in_items.length}{" "}
                    {s.stock_in_items.length === 1 ? "product" : "products"}
                  </p>
                </div>
                <p className="shrink-0 text-lg font-bold">{formatPeso(stockInTotal(s))}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
