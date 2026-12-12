"use client";

import { newId } from "@/lib/ids";
import { useActionState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, MoneyField, Select, SubmitButton, Textarea } from "@/components/ui";
import { PhotoInput } from "@/components/photo-input";
import {
  addMaintenanceAction,
  assignMachineAction,
  pullOutMachineAction,
  saveMachineAction,
  setMachineStatusAction,
} from "./actions";

export type MachineValues = {
  id: string;
  code: string;
  serial_no: string | null;
  model: string;
  purchase_cost: string;
  notes: string | null;
};

export function MachineForm({ mode, machine }: { mode: "create" | "edit"; machine: MachineValues }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveMachineAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="id" value={machine.id} />
      <Field label="Machine code" name="code" defaultValue={machine.code} placeholder="e.g. LF-M004" required />
      <Field label="Serial number" name="serial_no" defaultValue={machine.serial_no ?? ""} />
      <Field label="Model" name="model" defaultValue={machine.model} required />
      <MoneyField label="Purchase cost" name="purchase_cost" defaultValue={machine.purchase_cost} required />
      <Textarea label="Notes" name="notes" defaultValue={machine.notes ?? ""} />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">{mode === "create" ? "Add machine" : "Save details"}</SubmitButton>
    </ActionForm>
  );
}

export function AssignForm({
  machineId,
  partners,
  today,
}: {
  machineId: string;
  partners: { id: string; label: string }[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(assignMachineAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="machine_id" value={machineId} />
      <Select label="Partner store" name="partner_id" defaultValue="" required>
        <option value="">Choose a partner</option>
        {partners.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </Select>
      <Field label="Installed on" name="start_date" type="date" defaultValue={today} required />
      <Field label="Notes" name="notes" />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">Assign to partner</SubmitButton>
    </ActionForm>
  );
}

export function PullOutForm({ machineId, today }: { machineId: string; today: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(pullOutMachineAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="machine_id" value={machineId} />
      <Field label="Pulled out on" name="end_date" type="date" defaultValue={today} required />
      <Select label="Machine goes to" name="new_status" defaultValue="in_warehouse">
        <option value="in_warehouse">Warehouse</option>
        <option value="under_repair">Repair</option>
        <option value="retired">Retired (no longer used)</option>
      </Select>
      <Field label="Reason / notes" name="notes" />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton variant="danger" pendingText="Saving…">
        Pull out machine
      </SubmitButton>
    </ActionForm>
  );
}

export function StatusButtons({ machineId, options }: { machineId: string; options: { value: string; label: string }[] }) {
  const [state, formAction] = useActionState<FormState, FormData>(setMachineStatusAction, {});
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <form key={o.value} action={formAction}>
            <input type="hidden" name="machine_id" value={machineId} />
            <input type="hidden" name="status" value={o.value} />
            <SubmitButton variant={o.value === "retired" ? "danger" : "secondary"} pendingText="Saving…">
              {o.label}
            </SubmitButton>
          </form>
        ))}
      </div>
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
    </div>
  );
}

export function MaintenanceForm({ machineId, initialId, today }: { machineId: string; initialId: string; today: string }) {
  // Each blank form carries its own record id, so a retried submit saves once. After a
  // successful save the form starts over with a new id.
  const [state, formAction, pending] = useActionState<FormState & { nextId?: string }, FormData>(async (prev, fd) => {
    const result = await addMaintenanceAction(prev, fd);
    return { ...result, nextId: result.success ? newId() : prev.nextId };
  }, {});
  const id = state.nextId ?? initialId;

  return (
    <ActionForm key={id} action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="machine_id" value={machineId} />
      <Field label="Date" name="log_date" type="date" defaultValue={today} required />
      <Field label="Problem" name="issue" placeholder="e.g. Not freezing, leaking" required />
      <Textarea label="What was done" name="action_taken" />
      <MoneyField label="Cost" name="cost" defaultValue="0" required />
      <PhotoInput label="Photos" name="photo_paths" bucket="machine-photos" folder={machineId} multiple max={6} />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">Save maintenance</SubmitButton>
    </ActionForm>
  );
}
