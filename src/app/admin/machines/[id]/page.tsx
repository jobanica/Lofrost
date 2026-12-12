import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Empty, Section } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { formatDate, todayPH } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";
import { MACHINE_STATUS, MACHINE_STATUS_TONE, type MachineStatus } from "@/lib/labels";
import { AssignForm, MachineForm, MaintenanceForm, PullOutForm, StatusButtons } from "../machine-forms";

export const metadata = { title: "Machine · LOFROST" };

type Machine = {
  id: string;
  code: string;
  serial_no: string | null;
  model: string;
  purchase_cost_centavos: number;
  status: MachineStatus;
  notes: string | null;
};
type Assignment = {
  id: string;
  start_date: string;
  end_date: string | null;
  notes: string | null;
  partners: { id: string; store_name: string };
};
type Maintenance = {
  id: string;
  log_date: string;
  issue: string;
  action_taken: string;
  cost_centavos: number;
  photo_paths: string[];
};

const STATUS_ACTIONS: Record<Exclude<MachineStatus, "deployed">, { value: MachineStatus; label: string }[]> = {
  in_warehouse: [
    { value: "under_repair", label: "Send to repair" },
    { value: "retired", label: "Retire machine" },
  ],
  under_repair: [
    { value: "in_warehouse", label: "Repaired — back to warehouse" },
    { value: "retired", label: "Retire machine" },
  ],
  retired: [{ value: "in_warehouse", label: "Bring back to warehouse" }],
};

export default async function MachinePage(props: PageProps<"/admin/machines/[id]">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const [{ data: m }, { data: a }, { data: logs }, { data: partners }] = await Promise.all([
    supabase.from("machines").select("id, code, serial_no, model, purchase_cost_centavos, status, notes").eq("id", id).maybeSingle(),
    supabase
      .from("machine_assignments")
      .select("id, start_date, end_date, notes, partners(id, store_name)")
      .eq("machine_id", id)
      .order("start_date", { ascending: false }),
    supabase
      .from("machine_maintenance_logs")
      .select("id, log_date, issue, action_taken, cost_centavos, photo_paths")
      .eq("machine_id", id)
      .order("log_date", { ascending: false }),
    supabase.from("partners").select("id, store_name, barangay").neq("status", "pulled_out").order("store_name"),
  ]);
  if (!m) notFound();
  const machine = m as Machine;
  const assignments = (a ?? []) as unknown as Assignment[];
  const maintenance = (logs ?? []) as Maintenance[];
  const current = assignments.find((x) => x.end_date === null);
  const photoUrls = await signedUrls("machine-photos", maintenance.flatMap((l) => l.photo_paths));
  const today = todayPH();
  const totalRepairCost = maintenance.reduce((sum, l) => sum + l.cost_centavos, 0);

  return (
    <>
      <p className="mb-2">
        <Link href="/admin/machines" className="text-base text-brand-700">
          ← All machines
        </Link>
      </p>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle={machine.model}>{machine.code}</PageTitle>
        <Badge tone={MACHINE_STATUS_TONE[machine.status]}>{MACHINE_STATUS[machine.status]}</Badge>
      </div>

      <Section title="Where is it?">
        <Card>
          {current ? (
            <>
              <p className="mb-4 text-base">
                At{" "}
                <Link href={`/admin/partners/${current.partners.id}`} className="font-semibold text-brand-700 underline">
                  {current.partners.store_name}
                </Link>{" "}
                since {formatDate(current.start_date)}.
              </p>
              <PullOutForm machineId={machine.id} today={today} />
            </>
          ) : machine.status === "retired" ? (
            <>
              <p className="mb-4 text-base">This machine is retired.</p>
              <StatusButtons machineId={machine.id} options={STATUS_ACTIONS.retired} />
            </>
          ) : (
            <>
              <p className="mb-4 text-base">
                {machine.status === "under_repair" ? "Under repair." : "In the warehouse."} Assign it to a partner when it is installed.
              </p>
              {machine.status === "in_warehouse" ? (
                <AssignForm
                  machineId={machine.id}
                  today={today}
                  partners={(partners ?? []).map((p) => ({
                    id: p.id,
                    label: p.barangay ? `${p.store_name} — ${p.barangay}` : p.store_name,
                  }))}
                />
              ) : null}
              <div className="mt-4">
                <StatusButtons
                  machineId={machine.id}
                  options={machine.status === "deployed" ? [] : STATUS_ACTIONS[machine.status]}
                />
              </div>
            </>
          )}
        </Card>
      </Section>

      <Section title="Assignment history">
        {assignments.length === 0 ? (
          <Empty>Never deployed yet.</Empty>
        ) : (
          <Card>
            <ul className="divide-y divide-slate-100">
              {assignments.map((x) => (
                <li key={x.id} className="py-2">
                  <p className="text-base font-medium">{x.partners.store_name}</p>
                  <p className="text-sm text-slate-600">
                    {formatDate(x.start_date)} – {x.end_date ? formatDate(x.end_date) : "now"}
                    {x.notes ? ` · ${x.notes}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Section>

      <Section title={`Maintenance log${maintenance.length ? ` · total ${formatPeso(totalRepairCost)}` : ""}`}>
        <ul className="mb-4 space-y-3">
          {maintenance.map((l) => (
            <li key={l.id}>
              <Card>
                <p className="text-sm text-slate-500">
                  {formatDate(l.log_date)} · {formatPeso(l.cost_centavos)}
                </p>
                <p className="text-base font-semibold">{l.issue}</p>
                {l.action_taken ? <p className="text-base text-slate-700">{l.action_taken}</p> : null}
                {l.photo_paths.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {l.photo_paths.map((p) =>
                      photoUrls[p] ? (
                        <a key={p} href={photoUrls[p]} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                          <img src={photoUrls[p]} alt="" className="h-20 w-20 rounded-lg object-cover" />
                        </a>
                      ) : null,
                    )}
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
        <Card>
          <p className="mb-3 text-base font-semibold">Add maintenance</p>
          <MaintenanceForm machineId={machine.id} initialId={crypto.randomUUID()} today={today} />
        </Card>
      </Section>

      <Section title="Machine details">
        <Card>
          <MachineForm
            mode="edit"
            machine={{
              id: machine.id,
              code: machine.code,
              serial_no: machine.serial_no,
              model: machine.model,
              purchase_cost: centavosToInput(machine.purchase_cost_centavos),
              notes: machine.notes,
            }}
          />
        </Card>
      </Section>
    </>
  );
}
