import Link from "next/link";
import { Badge } from "@/components/bits";
import { formatPeso } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import type { StopRow } from "@/lib/delivery/data";
import { QueuedMarkFor } from "@/components/offline/queued-notice";

const STATE = {
  confirmed: { label: "Not yet packed", tone: "gray" },
  packed: { label: "Packed — not yet sent out", tone: "gray" },
  out_for_delivery: { label: "To deliver", tone: "blue" },
  delivered: { label: "Delivered", tone: "green" },
} as const;

export function StopCard({ stop, balance, today }: { stop: StopRow; balance: number; today: string }) {
  const state = STATE[stop.status as keyof typeof STATE] ?? { label: stop.status, tone: "gray" as const };
  const late = stop.status !== "delivered" && stop.delivery_date !== null && stop.delivery_date < today;
  const items = stop.order_items.reduce((n, i) => n + i.qty, 0);
  return (
    <li>
      <Link
        href={`/staff/deliveries/${stop.id}`}
        className={`block rounded-2xl bg-white p-4 shadow-sm ring-1 active:bg-slate-50 ${stop.status === "out_for_delivery" ? "ring-2 ring-brand-600" : "ring-slate-200"}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold">{stop.partners?.store_name}</p>
            <p className="text-base text-slate-600">{stop.partners?.address}</p>
            <p className="text-sm text-slate-500">
              {stop.order_no} · {items} {items === 1 ? "item" : "items"}
              {late && stop.delivery_date ? ` · was due ${formatDate(stop.delivery_date)}` : ""}
            </p>
            {stop.status === "out_for_delivery" ? <QueuedMarkFor kind="delivery" targetId={stop.id} /> : null}
          </div>
          <div className="shrink-0 text-right">
            <Badge tone={late ? "red" : state.tone}>{late ? "Late" : state.label}</Badge>
            <p className="mt-2 text-lg font-bold">{formatPeso(stop.total_centavos)}</p>
            {balance > 0 && stop.status !== "delivered" ? (
              <p className="text-sm text-amber-700">+ {formatPeso(balance)} unpaid</p>
            ) : null}
          </div>
        </div>
      </Link>
    </li>
  );
}
