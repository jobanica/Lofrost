import Link from "next/link";
import { describeMovement, type MovementRow } from "@/lib/inventory/data";
import { MOVEMENT_TYPE } from "@/lib/labels";
import { formatDateTime } from "@/lib/dates";

/** The append-only movement log, newest first. */
export function MovementList({ movements, showProduct = true }: { movements: MovementRow[]; showProduct?: boolean }) {
  return (
    <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200" data-testid="movements">
      {movements.map((m) => {
        const link =
          m.movement_type === "stock_in" && m.stock_in_items
            ? `/admin/inventory/stock-in/${m.stock_in_items.stock_in_id}`
            : m.orders
              ? `/admin/orders/${m.orders.id}`
              : null;
        const text = describeMovement(m);
        return (
          <li key={m.id} className="flex items-start justify-between gap-3 p-4">
            <div className="min-w-0">
              {showProduct ? <p className="text-base font-semibold">{m.products?.name}</p> : null}
              <p className="text-base">
                <span className="font-medium">{MOVEMENT_TYPE[m.movement_type]}</span>
                {" · "}
                {link ? (
                  <Link href={link} className="text-brand-700 underline">
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </p>
              <p className="text-sm text-slate-500">
                {formatDateTime(m.created_at)}
                {m.profiles ? ` · ${m.profiles.full_name}` : ""}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className={`text-lg font-bold ${m.qty_change > 0 ? "text-green-700" : "text-red-700"}`}>
                {m.qty_change > 0 ? "+" : "−"}
                {Math.abs(m.qty_change)}
              </p>
              <p className="text-sm text-slate-500">
                {m.balance_after} {m.products?.unit} left
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
