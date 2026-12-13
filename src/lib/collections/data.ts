import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CollectionStatus, NotCollectedReason, PaymentMethod, PaymentSource, PaymentStatus } from "@/lib/labels";

export type TaskRow = {
  id: string;
  partner_id: string;
  collector_id: string | null;
  task_date: string;
  due_amount_centavos: number;
  status: CollectionStatus;
  not_collected_reason: NotCollectedReason | null;
  promised_date: string | null;
  notes: string | null;
  completed_at: string | null;
  partners: {
    store_name: string;
    owner_name: string;
    mobile: string | null;
    address: string | null;
    barangay: string | null;
    latitude: number | null;
    longitude: number | null;
    routes: { name: string } | null;
  } | null;
  payments: { id: string; receipt_no: string; amount_centavos: number; method: PaymentMethod; status: PaymentStatus }[];
  collector: { full_name: string } | null;
};

const TASK_COLUMNS =
  "id, partner_id, collector_id, task_date, due_amount_centavos, status, not_collected_reason, promised_date, notes, completed_at, " +
  "partners(store_name, owner_name, mobile, address, barangay, latitude, longitude, routes(name)), " +
  "payments(id, receipt_no, amount_centavos, method, status), " +
  "collector:profiles!collection_tasks_collector_id_fkey(full_name)";

/** Amount collected on a task = sum of its payments (rejected GCash does not count). */
export function collectedOf(task: Pick<TaskRow, "payments">): number {
  return task.payments.filter((p) => p.status !== "rejected").reduce((n, p) => n + p.amount_centavos, 0);
}

/** Tasks of a day (RLS: admin sees all, staff only their own). */
export async function getTasksForDate(date: string): Promise<{ tasks: TaskRow[]; error?: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("collection_tasks").select(TASK_COLUMNS).eq("task_date", date);
  if (error) return { tasks: [], error: "Could not load your collections." };
  return { tasks: (data ?? []) as unknown as TaskRow[] };
}

export async function getTask(id: string): Promise<TaskRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("collection_tasks").select(TASK_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as TaskRow | null) ?? null;
}

export type CashRow = {
  id: string;
  receipt_no: string;
  amount_centavos: number;
  source: PaymentSource;
  paid_at: string;
  collected_by: string;
  partners: { store_name: string } | null;
  collector: { full_name: string } | null;
};

/** Cash collected and not yet handed to the office. Staff: pass their own id. Admin: everyone's. */
export async function getUnremittedCash(staffId?: string): Promise<CashRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("payments")
    .select("id, receipt_no, amount_centavos, source, paid_at, collected_by, partners(store_name), collector:profiles!payments_collected_by_fkey(full_name)")
    .eq("method", "cash")
    .is("remittance_id", null)
    .not("collected_by", "is", null)
    .order("paid_at");
  if (staffId) q = q.eq("collected_by", staffId);
  const { data } = await q;
  return (data ?? []) as unknown as CashRow[];
}

export type RemittanceRow = {
  id: string;
  staff_id: string;
  remit_date: string;
  expected_cash_centavos: number;
  remitted_cash_centavos: number;
  difference_centavos: number;
  notes: string | null;
  created_at: string;
  staff: { full_name: string } | null;
  receiver: { full_name: string } | null;
};

/** Remittances (RLS: admin all, staff their own), newest first. */
export async function listRemittances(limit = 50): Promise<RemittanceRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("remittances")
    .select(
      "id, staff_id, remit_date, expected_cash_centavos, remitted_cash_centavos, difference_centavos, notes, created_at, " +
        "staff:profiles!remittances_staff_id_fkey(full_name), receiver:profiles!remittances_received_by_fkey(full_name)",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as unknown as RemittanceRow[];
}

/** Active staff, for assigning collectors (admin). */
export async function listActiveStaff(): Promise<{ id: string; full_name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name").eq("role", "staff").eq("is_active", true).order("full_name");
  return (data ?? []) as { id: string; full_name: string }[];
}
