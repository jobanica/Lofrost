import Link from "next/link";
import { Badge } from "@/components/bits";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { COLLECTION_STATUS, COLLECTION_STATUS_TONE, NOT_COLLECTED_REASON, PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/labels";
import { collectedOf, type TaskRow } from "@/lib/collections/data";
import { QueuedMarkFor } from "@/components/offline/queued-notice";

export function TaskStatusBadge({ status }: { status: TaskRow["status"] }) {
  return <Badge tone={COLLECTION_STATUS_TONE[status]}>{COLLECTION_STATUS[status]}</Badge>;
}

/** One line of what happened: "₱200.00 cash" / "Not collected — Store closed". */
export function taskOutcome(task: TaskRow): string | null {
  if (task.status === "pending") return null;
  if (task.status === "not_collected") {
    const reason = task.not_collected_reason === "promised_date" && task.promised_date
      ? `Promised to pay on ${formatDate(task.promised_date)}`
      : task.not_collected_reason
        ? NOT_COLLECTED_REASON[task.not_collected_reason]
        : "";
    return `Not collected — ${reason}`;
  }
  const collected = collectedOf(task);
  if (collected === 0) return "Already paid";
  return task.payments
    .map((p) => `${formatPeso(p.amount_centavos)} ${PAYMENT_METHOD[p.method]}${p.status === "pending_verification" ? " (waiting for check)" : ""}`)
    .join(", ");
}

/** Card in the collector's list. */
export function TaskCard({ task, owedNow, href }: { task: TaskRow; owedNow: number | null; href: string }) {
  const outcome = taskOutcome(task);
  return (
    <li>
      <Link
        href={href}
        className={`block rounded-2xl bg-white p-4 shadow-sm ring-1 active:bg-slate-50 ${task.status === "pending" ? "ring-2 ring-brand-600" : "ring-slate-200"}`}
        data-testid="task-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold">{task.partners?.store_name}</p>
            <p className="text-base text-slate-600">{task.partners?.address}</p>
            {outcome ? <p className="text-sm text-slate-600">{outcome}</p> : null}
            {task.status === "pending" ? <QueuedMarkFor kind="collection" targetId={task.id} /> : null}
          </div>
          <div className="shrink-0 text-right">
            <TaskStatusBadge status={task.status} />
            <p className="mt-2 text-lg font-bold">{formatPeso(task.status === "pending" && owedNow !== null ? Math.max(owedNow, 0) : task.due_amount_centavos)}</p>
            {task.status === "pending" ? <p className="text-sm text-slate-500">to collect</p> : null}
          </div>
        </div>
      </Link>
    </li>
  );
}

/** Saved result of a task, for its page. */
export function TaskResult({ task, receiptHref }: { task: TaskRow; receiptHref?: (paymentId: string) => string }) {
  return (
    <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" data-testid="task-result">
      <div className="flex items-center justify-between gap-3">
        <TaskStatusBadge status={task.status} />
        {task.completed_at ? <span className="text-sm text-slate-500">{formatDateTime(task.completed_at)}</span> : null}
      </div>
      <p className="text-base">{taskOutcome(task)}</p>
      {task.payments.length > 0 ? (
        <ul className="space-y-1 text-base">
          {task.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{formatPeso(p.amount_centavos)}</span>
              <span>{PAYMENT_METHOD[p.method]}</span>
              {receiptHref ? (
                <Link href={receiptHref(p.id)} className="text-sm text-brand-700 underline">
                  {p.receipt_no}
                </Link>
              ) : (
                <span className="text-sm text-slate-500">{p.receipt_no}</span>
              )}
              {p.method === "gcash" ? <span className="text-sm text-slate-600">{PAYMENT_STATUS[p.status]}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {task.notes ? <p className="text-base text-slate-600">Note: {task.notes}</p> : null}
    </div>
  );
}
