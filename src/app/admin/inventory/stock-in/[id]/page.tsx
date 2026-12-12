import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Card, Detail } from "@/components/bits";
import { getStockIn, stockInTotal } from "@/lib/inventory/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";

export const metadata = { title: "Delivery · LOFROST" };

export default async function StockInDetailPage({ params, searchParams }: PageProps<"/admin/inventory/stock-in/[id]">) {
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const s = /^[0-9a-f-]{36}$/i.test(id) ? await getStockIn(id) : null;
  if (!s) notFound();

  return (
    <>
      <Link href="/admin/inventory/stock-in" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Deliveries
      </Link>
      {saved ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
          Stock in saved. Stock on hand is updated.
        </p>
      ) : null}
      <PageTitle subtitle={formatDate(s.received_date)}>{s.supplier_name}</PageTitle>

      <Card className="mb-6">
        <dl className="divide-y divide-slate-100">
          <Detail label="DR / invoice no.">{s.reference_no}</Detail>
          <Detail label="Recorded">
            {formatDateTime(s.created_at)}
            {s.profiles ? ` by ${s.profiles.full_name}` : ""}
          </Detail>
          <Detail label="Notes">{s.notes}</Detail>
        </dl>
      </Card>

      <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        {s.stock_in_items.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-3 p-4">
            <div>
              <Link href={`/admin/inventory/${i.product_id}`} className="text-base font-semibold text-brand-700 underline">
                {i.products?.name}
              </Link>
              <p className="text-base text-slate-600">
                {i.qty} {i.products?.unit} × {formatPeso(i.unit_cost_centavos)}
              </p>
              {i.batch_no || i.expiry_date ? (
                <p className="text-sm text-slate-500">
                  Batch {i.batch_no ?? "—"}
                  {i.expiry_date ? ` · expires ${formatDate(i.expiry_date)}` : ""}
                </p>
              ) : null}
            </div>
            <p className="text-base font-semibold">{formatPeso(i.qty * i.unit_cost_centavos)}</p>
          </li>
        ))}
        <li className="flex items-center justify-between p-4">
          <p className="text-lg font-bold">Total cost</p>
          <p className="text-xl font-bold">{formatPeso(stockInTotal(s))}</p>
        </li>
      </ul>
    </>
  );
}
