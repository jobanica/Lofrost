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
// Wide screens (xl): order rows line up as a table under OrderListHeader. Phone: each order is a card.
// One set of elements for both: on xl the wrappers become `contents`, so every value is a grid cell.
const COLS_WITH_STORE = "xl:grid-cols-[6.5rem_minmax(0,1fr)_10.5rem_4.5rem_7rem_9rem_1rem]";
const COLS = "xl:grid-cols-[6.5rem_minmax(0,1fr)_4.5rem_7rem_9rem_1rem]";

/** Column names above a list of OrderListItem (wide screens only). */
export function OrderListHeader({ showStore = false }: { showStore?: boolean }) {
  const th = "text-xs font-semibold tracking-wide text-slate-500 uppercase";
  return (
    <div aria-hidden className={`mb-2 hidden gap-3 px-5 xl:grid ${showStore ? COLS_WITH_STORE : COLS}`}>
      <span className={th}>Order</span>
      {showStore ? <span className={th}>Store</span> : null}
      <span className={th}>Date</span>
      <span className={th}>Items</span>
      <span className={`${th} text-right`}>Total</span>
      <span className={th}>Status</span>
      <span />
    </div>
  );
}

export function OrderListItem({ order, href, showStore = false }: { order: OrderRow; href: string; showStore?: boolean }) {
  const count = order.order_items.reduce((sum, i) => sum + i.qty, 0);
  const encoded = showStore && order.source === "admin_encoded";
  return (
    <li>
      <Link
        href={href}
        className={`group block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50 xl:grid xl:items-center xl:gap-3 xl:px-5 xl:py-3 xl:shadow-none xl:transition-colors xl:hover:bg-brand-600 xl:hover:ring-brand-600 ${
          showStore ? COLS_WITH_STORE : COLS
        }`}
      >
        <div className="flex items-start justify-between gap-3 xl:contents">
          <div className="min-w-0 xl:contents">
            {showStore ? (
              <p className="truncate text-lg font-semibold xl:order-2 xl:text-base xl:font-medium xl:group-hover:text-white">
                {order.partners?.store_name}
              </p>
            ) : null}
            <p
              className={`xl:order-1 xl:text-base xl:font-semibold xl:text-slate-900 xl:group-hover:text-white ${
                showStore ? "text-base text-slate-600" : "text-lg font-semibold"
              }`}
            >
              {order.order_no}
            </p>
            <p className="text-sm text-slate-500 xl:contents">
              <span className="xl:order-3 xl:text-sm xl:text-slate-600 xl:group-hover:text-brand-100">
                {formatDateTime(order.created_at)}
              </span>
              <span className="xl:hidden"> · </span>
              <span className="xl:order-4 xl:text-sm xl:text-slate-600 xl:group-hover:text-brand-100">
                {count} {count === 1 ? "item" : "items"}
              </span>
              {encoded ? <span className="xl:hidden"> · encoded by admin</span> : null}
            </p>
          </div>
          <div className="shrink-0 text-right xl:contents">
            <span className="xl:order-6 xl:text-left">
              <OrderStatusBadge status={order.status} />
            </span>
            <p className="mt-2 text-lg font-bold xl:order-5 xl:mt-0 xl:text-base xl:group-hover:text-white">
              {formatPeso(order.total_centavos)}
            </p>
          </div>
        </div>
        <svg
          viewBox="0 0 24 24"
          className="hidden h-5 w-5 text-slate-400 xl:order-7 xl:block xl:group-hover:text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="m9 18 6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    </li>
  );
}
