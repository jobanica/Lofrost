import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Empty, LinkButton } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/dates";
import { MACHINE_STATUS, MACHINE_STATUS_TONE, type MachineStatus } from "@/lib/labels";

export const metadata = { title: "Machines · LOFROST" };

type Row = {
  id: string;
  code: string;
  model: string;
  status: MachineStatus;
  machine_assignments: { start_date: string; end_date: string | null; partners: { store_name: string } }[];
};

export default async function MachinesPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("machines")
    .select("id, code, model, status, machine_assignments(start_date, end_date, partners(store_name))")
    .order("code");
  const machines = (data ?? []) as unknown as Row[];
  const counts = machines.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.status]: (acc[m.status] ?? 0) + 1 }), {});

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle
          subtitle={(Object.keys(MACHINE_STATUS) as MachineStatus[])
            .filter((s) => counts[s])
            .map((s) => `${counts[s]} ${MACHINE_STATUS[s].toLowerCase()}`)
            .join(" · ")}
        >
          Machines
        </PageTitle>
        <LinkButton href="/admin/machines/new">+ Add</LinkButton>
      </div>
      {error ? <p className="text-red-700">Could not load machines.</p> : null}
      {machines.length === 0 && !error ? <Empty>No machines yet.</Empty> : null}
      <ul className="space-y-3">
        {machines.map((m) => {
          const open = m.machine_assignments.find((a) => a.end_date === null);
          return (
            <li key={m.id}>
              <Link href={`/admin/machines/${m.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-semibold">{m.code}</p>
                    <p className="text-base text-slate-600">{m.model}</p>
                    {open ? (
                      <p className="text-sm text-slate-500">
                        At {open.partners.store_name} since {formatDate(open.start_date)}
                      </p>
                    ) : null}
                  </div>
                  <Badge tone={MACHINE_STATUS_TONE[m.status]}>{MACHINE_STATUS[m.status]}</Badge>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
