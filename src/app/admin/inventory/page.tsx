import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Empty, LinkButton, Section } from "@/components/bits";
import { getStockLevels, type StockLevel } from "@/lib/inventory/data";
import { keysOf, PRODUCT_CATEGORY } from "@/lib/labels";

export const metadata = { title: "Inventory · LOFROST" };

function StockRow({ s }: { s: StockLevel }) {
  return (
    <li>
      <Link
        href={`/admin/inventory/${s.product_id}`}
        className={`flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 active:bg-slate-50 ${
          s.is_low ? "ring-amber-300" : "ring-slate-200"
        }`}
      >
        <div className="min-w-0">
          <p className="text-base font-semibold">
            {s.name}
            {s.is_active ? "" : <span className="font-normal text-slate-500"> (hidden)</span>}
          </p>
          <p className="text-sm text-slate-500">Low when {s.low_stock_threshold} or less</p>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-xl font-bold ${s.is_low ? "text-amber-700" : ""}`}>
            {s.qty_on_hand} <span className="text-base font-normal text-slate-500">{s.unit}</span>
          </p>
          {s.is_low ? <Badge tone={s.qty_on_hand === 0 ? "red" : "amber"}>{s.qty_on_hand === 0 ? "Out of stock" : "Low"}</Badge> : null}
        </div>
      </Link>
    </li>
  );
}

export default async function InventoryPage() {
  const { levels, error } = await getStockLevels();
  const low = levels.filter((s) => s.is_low && s.is_active);

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle="Warehouse stock on hand">Inventory</PageTitle>
        <LinkButton href="/admin/inventory/stock-in/new">+ Stock in</LinkButton>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3">
        <LinkButton href="/admin/inventory/stock-in" variant="secondary">Deliveries</LinkButton>
        <LinkButton href="/admin/inventory/movements" variant="secondary">Movement log</LinkButton>
      </div>
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}

      {low.length > 0 ? (
        <Section title={`Low stock (${low.length})`}>
          <ul className="space-y-3" data-testid="low-stock">
            {low.map((s) => (
              <StockRow key={s.product_id} s={s} />
            ))}
          </ul>
        </Section>
      ) : null}

      {levels.length === 0 && !error ? <Empty>No products yet.</Empty> : null}
      {keysOf(PRODUCT_CATEGORY).map((category) => {
        const items = levels.filter((s) => s.category === category);
        if (items.length === 0) return null;
        return (
          <Section key={category} title={PRODUCT_CATEGORY[category]}>
            <ul className="space-y-3">
              {items.map((s) => (
                <StockRow key={s.product_id} s={s} />
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
