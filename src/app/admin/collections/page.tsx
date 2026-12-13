import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, Section } from "@/components/bits";
import { DayPicker } from "@/components/day-picker";
import { TaskStatusBadge, taskOutcome } from "@/components/collections/task-view";
import { collectedOf, getTasksForDate, listActiveStaff, type TaskRow } from "@/lib/collections/data";
import { formatDate, isIsoDate, todayPH } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { AssignCollectorForm, GenerateTodayButton } from "./collection-forms";

export const metadata = { title: "Collections · LOFROST" };

function TaskLine({ task, staff }: { task: TaskRow; staff?: { id: string; full_name: string }[] }) {
  const outcome = taskOutcome(task);
  return (
    <li className="rounded-xl bg-white p-3 ring-1 ring-slate-200" data-testid="admin-task">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/admin/partners/${task.partner_id}`} className="text-base font-semibold underline decoration-slate-300">
            {task.partners?.store_name}
          </Link>
          <p className="text-sm text-slate-500">
            {task.partners?.barangay ?? ""} · owed {formatPeso(task.due_amount_centavos)}
          </p>
          {outcome ? <p className="text-sm text-slate-700">{outcome}</p> : null}
        </div>
        <TaskStatusBadge status={task.status} />
      </div>
      {staff && task.status === "pending" ? <AssignCollectorForm taskId={task.id} staff={staff} /> : null}
    </li>
  );
}

export default async function AdminCollectionsPage({ searchParams }: PageProps<"/admin/collections">) {
  const { date: raw } = await searchParams;
  const today = todayPH();
  const date = isIsoDate(raw) ? raw : today;
  const [{ tasks, error }, staff] = await Promise.all([getTasksForDate(date), listActiveStaff()]);

  const unassigned = tasks.filter((t) => !t.collector_id);
  const byCollector = new Map<string, TaskRow[]>();
  for (const t of tasks.filter((t) => t.collector_id)) {
    byCollector.set(t.collector_id!, [...(byCollector.get(t.collector_id!) ?? []), t]);
  }
  const due = tasks.reduce((n, t) => n + t.due_amount_centavos, 0);
  const collected = tasks.reduce((n, t) => n + collectedOf(t), 0);
  const doneCount = tasks.filter((t) => t.status !== "pending").length;

  return (
    <>
      <PageTitle subtitle="Stores to collect from, made every morning at 6:00 AM">Collections</PageTitle>
      <DayPicker basePath="/admin/collections" date={date} label="Collection date" />
      <h2 className="mb-1 text-lg font-semibold">{date === today ? "Today" : formatDate(date)}</h2>
      <p className="mb-4 text-base text-slate-700" data-testid="collections-summary">
        {tasks.length} {tasks.length === 1 ? "store" : "stores"} · {doneCount} done · collected {formatPeso(collected)} of {formatPeso(due)}
      </p>
      {date === today ? (
        <div className="mb-6">
          <GenerateTodayButton />
        </div>
      ) : null}
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      {tasks.length === 0 && !error ? <Empty>No collections on this day.</Empty> : null}

      {unassigned.length > 0 ? (
        <Section title={`No collector yet (${unassigned.length})`}>
          <ul className="space-y-2">
            {unassigned.map((t) => (
              <TaskLine key={t.id} task={t} staff={staff} />
            ))}
          </ul>
        </Section>
      ) : null}

      {[...byCollector.entries()].map(([collectorId, list]) => {
        const done = list.filter((t) => t.status !== "pending").length;
        return (
          <Section key={collectorId} title={`${list[0].collector?.full_name ?? "Collector"} — ${done} of ${list.length} done`}>
            <ul className="space-y-2">
              {list.map((t) => (
                <TaskLine key={t.id} task={t} />
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
