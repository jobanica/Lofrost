import Link from "next/link";
import { Badge, Card } from "@/components/bits";
import { formatPeso } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { ORDER_STATUS, ORDER_STATUS_TONE, ORDER_STEPS, type OrderStatus } from "@/lib/labels";
import type { OrderRow } from "@/lib/orders/data";

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_STATUS_TONE[status]}>{ORDER_STATUS[status]}</Badge>;
}

const STEP_TIME: Record<(typeof ORDER_STEPS)[number], keyof OrderRow> = {
  pending: "created_at",
  confirmed: "confirmed_at",
  packed: "packed_at",
  out_for_delivery: "out_for_delivery_at",
  delivered: "delivered_at",
};

/** Pending → Confirmed → Packed → Out for delivery → Delivered, with the time of each step. */
export function OrderSteps({ order }: { order: OrderRow }) {
  if (order.status === "cancelled") {
    return (
      <Card className="bg-slate-50">
        <p className="text-lg font-semibold">Cancelled</p>
        {order.cancelled_at ? <p className="text-base text-slate-600">{formatDateTime(order.cancelled_at)}</p> : null}
        {order.cancel_reason ? <p className="mt-1 text-base">Reason: {order.cancel_reason}</p> : null}
      </Card>
    );
  }
  const current = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
  return (
    <ol className="space-y-0" aria-label="Order progress">
      {ORDER_STEPS.map((step, i) => {
        const done = i <= current;
        const time = order[STEP_TIME[step]] as string | null;
        return (
          <li key={step} className="flex gap-3" aria-current={i === current ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${
                  done ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              {i < ORDER_STEPS.length - 1 ? (
                <span className={`w-0.5 flex-1 ${i < current ? "bg-brand-600" : "bg-slate-200"}`} />
              ) : null}
            </div>
            <div className="pb-4">
              <p className={`text-base ${i === current ? "font-bold" : done ? "font-medium" : "text-slate-500"}`}>
                {ORDER_STATUS[step]}
              </p>
              {done && time ? <p className="text-sm text-slate-500">{formatDateTime(time)}</p> : null}
              {step === "out_for_delivery" && order.delivery_date && i > current ? (
                <p className="text-sm text-slate-500">Delivery on {formatDate(order.delivery_date)}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderItems({ order }: { order: OrderRow }) {
  return (
    <ul className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      {order.order_items.map((item) => (
        <li key={item.id} className="flex items-start justify-between gap-3 p-4">
          <div>
            <p className="text-base font-semibold">{item.product_name}</p>
            <p className="text-base text-slate-600">
              {item.qty} {item.unit} × {formatPeso(item.unit_price_centavos)}
            </p>
          </div>
          <p className="text-base font-semibold">{formatPeso(item.line_total_centavos)}</p>
        </li>
      ))}
      <li className="flex items-center justify-between p-4">
        <p className="text-lg font-bold">Total</p>
        <p className="text-xl font-bold" data-testid="order-total">{formatPeso(order.total_centavos)}</p>
      </li>
    </ul>
  );
}

/** One row in an order list. */
export function OrderListItem({ order, href, showStore = false }: { order: OrderRow; href: string; showStore?: boolean }) {
  const count = order.order_items.reduce((sum, i) => sum + i.qty, 0);
  return (
    <li>
      <Link href={href} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {showStore ? <p className="truncate text-lg font-semibold">{order.partners?.store_name}</p> : null}
            <p className={showStore ? "text-base text-slate-600" : "text-lg font-semibold"}>{order.order_no}</p>
            <p className="text-sm text-slate-500">
              {formatDateTime(order.created_at)} · {count} {count === 1 ? "item" : "items"}
              {showStore && order.source === "admin_encoded" ? " · encoded by admin" : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <OrderStatusBadge status={order.status} />
            <p className="mt-2 text-lg font-bold">{formatPeso(order.total_centavos)}</p>
          </div>
        </div>
      </Link>
    </li>
  );
}
