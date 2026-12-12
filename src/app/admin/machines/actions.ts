"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import {
  assignMachineSchema,
  firstError,
  formToObject,
  machineSchema,
  machineStatusSchema,
  maintenanceSchema,
  pullOutSchema,
} from "@/lib/validation";
import { friendlyDbError, isRepeatedInsert } from "@/lib/db-errors";
import type { FormState } from "@/lib/auth/actions";

function refresh(machineId: string) {
  revalidatePath("/admin/machines");
  revalidatePath(`/admin/machines/${machineId}`);
}

export async function saveMachineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = machineSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { id, purchase_cost, ...rest } = parsed.data;
  const row = { ...rest, purchase_cost_centavos: purchase_cost };

  const supabase = await createClient();
  const isCreate = formData.get("mode") === "create";
  const { error } = isCreate
    ? await supabase.from("machines").insert({ id, ...row })
    : await supabase.from("machines").update(row).eq("id", id);
  if (error && !isRepeatedInsert(error, "machines")) {
    return { error: friendlyDbError(error, "Another machine already has this code.") };
  }

  refresh(id);
  if (isCreate) redirect(`/admin/machines/${id}`);
  return { success: "Machine details saved." };
}

export async function assignMachineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = assignMachineSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_machine", {
    p_machine_id: d.machine_id,
    p_partner_id: d.partner_id,
    p_start_date: d.start_date,
    p_notes: d.notes,
  });
  if (error) return { error: friendlyDbError(error) };

  refresh(d.machine_id);
  revalidatePath(`/admin/partners/${d.partner_id}`);
  return { success: "Machine assigned." };
}

export async function pullOutMachineAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = pullOutSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("end_machine_assignment", {
    p_machine_id: d.machine_id,
    p_end_date: d.end_date,
    p_new_status: d.new_status,
    p_notes: d.notes,
  });
  if (error) return { error: friendlyDbError(error) };

  refresh(d.machine_id);
  return { success: "Machine pulled out." };
}

export async function setMachineStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const parsed = machineStatusSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_machine_status", {
    p_machine_id: parsed.data.machine_id,
    p_status: parsed.data.status,
  });
  if (error) return { error: friendlyDbError(error) };

  refresh(parsed.data.machine_id);
  return { success: "Status updated." };
}

export async function addMaintenanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireRole("admin");
  const parsed = maintenanceSchema.safeParse(formToObject(formData, ["photo_paths"]));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { cost, ...rest } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("machine_maintenance_logs")
    .insert({ ...rest, cost_centavos: cost, created_by: me.id });
  if (error && !isRepeatedInsert(error, "machine_maintenance_logs")) return { error: friendlyDbError(error) };

  refresh(rest.machine_id);
  return { success: "Maintenance saved." };
}
