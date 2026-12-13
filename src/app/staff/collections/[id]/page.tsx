import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Card, Section } from "@/components/bits";
import { CollectionForm } from "@/components/collections/collection-form";
import { TaskResult } from "@/components/collections/task-view";
import { StoreContactCard } from "@/components/store-contact";
import { getTask } from "@/lib/collections/data";
import { getBalances } from "@/lib/delivery/data";
import { formatDate, todayPH } from "@/lib/dates";
import { formatPeso } from "@/lib/money";

export const metadata = { title: "Collection · LOFROST" };

export default async function StaffCollectionPage({ params, searchParams }: PageProps<"/staff/collections/[id]">) {
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  // RLS: a collector can only load their own tasks.
  const task = /^[0-9a-f-]{36}$/i.test(id) ? await getTask(id) : null;
  if (!task) notFound();
  const balances = await getBalances([task.partner_id]);
  const b = balances.get(task.partner_id) ?? { balance: 0, pendingGcash: 0 };
  const owedNow = b.balance - b.pendingGcash;

  return (
    <>
      <Link href="/staff/collections" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Collections
      </Link>
      {done ? (
        <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-base font-medium text-green-800 ring-1 ring-green-200">
          Saved. Thank you!
        </p>
      ) : null}
      <PageTitle subtitle={`Collection · ${formatDate(task.task_date)}`}>{task.partners?.store_name}</PageTitle>
      <StoreContactCard store={task.partners} />

      <Card className="mb-6">
        <p className="text-base text-slate-600">To collect now</p>
        <p className="text-3xl font-bold" data-testid="owed-now">{formatPeso(Math.max(owedNow, 0))}</p>
        <p className="text-sm text-slate-500">Owed this morning: {formatPeso(task.due_amount_centavos)}</p>
        {b.pendingGcash > 0 ? (
          <p className="mt-1 text-base text-amber-800">{formatPeso(b.pendingGcash)} GCash already sent, waiting for check (not included).</p>
        ) : null}
      </Card>

      {task.status === "pending" ? (
        <Section title="What happened?">
          <CollectionForm
            taskId={task.id}
            partnerId={task.partner_id}
            dueAmount={task.due_amount_centavos}
            owedNow={owedNow}
            today={todayPH()}
            idempotencyKey={randomUUID()}
            storeName={task.partners?.store_name ?? "Store"}
          />
        </Section>
      ) : (
        <Section title="Result">
          <TaskResult task={task} />
        </Section>
      )}
    </>
  );
}
