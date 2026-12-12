import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Empty, Section } from "@/components/bits";
import { getBatches, getMovements, getStockLevels } from "@/lib/inventory/data";
import { formatDate, todayPH } from "@/lib/dates";
import { AdjustStockForm } from "../inventory-forms";
import { MovementList } from "../movement-list";

export const metadata = { title: "Stock · LOFROST" };

export default async function ProductStockPage({ params }: PageProps<"/admin/inventory/[productId]">) {
  const { productId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(productId)) notFound();
  const [{ levels }, { movements }, batches] = await Promise.all([
    getStockLevels(),
    getMovements({ productId, limit: 100 }),
    getBatches(productId),
  ]);
  const s = levels.find((l) => l.product_id === productId);
  if (!s) notFound();
  const today = todayPH();

  return (
    <>
      <Link href="/admin/inventory" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Inventory
      </Link>
      <PageTitle>{s.name}</PageTitle>

      <Card className="mb-8 flex items-center justify-between gap-3">
        <div>
          <p className="text-base text-slate-600">On hand</p>
          <p className="text-3xl font-bold" data-testid="on-hand">
            {s.qty_on_hand} <span className="text-lg font-normal text-slate-500">{s.unit}</span>
          </p>
          <p className="text-sm text-slate-500">Low when {s.low_stock_threshold} or less</p>
        </div>
        {s.is_low ? <Badge tone={s.qty_on_hand === 0 ? "red" : "amber"}>{s.qty_on_hand === 0 ? "Out of stock" : "Low stock"}</Badge> : null}
      </Card>

      <Section title="Adjust stock">
        <Card>
          <AdjustStockForm productId={s.product_id} unit={s.unit} initialKey={randomUUID()} />
        </Card>
      </Section>

      {batches.some((b) => b.batch_no || b.expiry_date) ? (
        <Section title="Batches received">
          <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {batches.map((b) => {
              const expired = b.expiry_date !== null && b.expiry_date < today;
              return (
                <li key={b.id} className="flex items-start justify-between gap-3 p-4">
                  <div>
                    <p className="text-base font-semibold">Batch {b.batch_no ?? "—"}</p>
                    <p className="text-sm text-slate-500">
                      {b.qty} {s.unit} received {b.stock_ins ? formatDate(b.stock_ins.received_date) : ""}
                    </p>
                  </div>
                  {b.expiry_date ? (
                    <div className="text-right">
                      <p className={`text-base ${expired ? "font-semibold text-red-700" : ""}`}>Expires {formatDate(b.expiry_date)}</p>
                      {expired ? <Badge tone="red">Expired</Badge> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      <Section title="Movement history">
        {movements.length === 0 ? <Empty>No stock movements yet.</Empty> : <MovementList movements={movements} showProduct={false} />}
      </Section>
    </>
  );
}
