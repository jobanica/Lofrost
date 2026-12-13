import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { LedgerEntryType, PaymentMethod, PaymentSource, PaymentStatus } from "@/lib/labels";

export type PaymentRow = {
  id: string;
  receipt_no: string;
  partner_id: string;
  amount_centavos: number;
  method: PaymentMethod;
  status: PaymentStatus;
  gcash_ref_no: string | null;
  proof_photo_path: string | null;
  source: PaymentSource;
  order_id: string | null;
  paid_at: string;
  verified_at: string | null;
  rejection_reason: string | null;
  notes: string | null;
  created_at: string;
  partners: { store_name: string; owner_name: string; barangay: string | null } | null;
  orders: { order_no: string } | null;
  // Names of LOFROST people: only admin can read other profiles (RLS), so these are null for partners.
  collector: { full_name: string } | null;
  recorder: { full_name: string } | null;
  verifier: { full_name: string } | null;
};

const PAYMENT_COLUMNS =
  "id, receipt_no, partner_id, amount_centavos, method, status, gcash_ref_no, proof_photo_path, source, order_id, " +
  "paid_at, verified_at, rejection_reason, notes, created_at, " +
  "partners(store_name, owner_name, barangay), orders(order_no), " +
  "collector:profiles!payments_collected_by_fkey(full_name), recorder:profiles!payments_recorded_by_fkey(full_name), " +
  "verifier:profiles!payments_verified_by_fkey(full_name)";

/** Payments the caller may see (RLS), newest first. */
export async function listPayments(opts: {
  partnerId?: string;
  status?: PaymentStatus;
  method?: PaymentMethod;
  limit?: number;
  oldestFirst?: boolean;
}): Promise<{ payments: PaymentRow[]; error?: string }> {
  const supabase = await createClient();
  let q = supabase
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .order("created_at", { ascending: opts.oldestFirst ?? false })
    .limit(opts.limit ?? 100);
  if (opts.partnerId) q = q.eq("partner_id", opts.partnerId);
  if (opts.status) q = q.eq("status", opts.status);
  if (opts.method) q = q.eq("method", opts.method);
  const { data, error } = await q;
  if (error) return { payments: [], error: "Could not load payments." };
  return { payments: (data ?? []) as unknown as PaymentRow[] };
}

export async function getPayment(id: string): Promise<PaymentRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("payments").select(PAYMENT_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as PaymentRow | null) ?? null;
}

/** If this payment's ledger credit was later corrected (reversed), when and why. */
export async function getPaymentCorrection(paymentId: string): Promise<{ entry_date: string; description: string } | null> {
  const supabase = await createClient();
  const { data: entry } = await supabase
    .from("ledger_entries")
    .select("id")
    .eq("payment_id", paymentId)
    .eq("entry_type", "payment")
    .maybeSingle();
  if (!entry) return null;
  const { data } = await supabase
    .from("ledger_entries")
    .select("entry_date, description")
    .eq("reverses_entry_id", entry.id)
    .maybeSingle();
  return (data as { entry_date: string; description: string } | null) ?? null;
}

export async function countPendingGcash(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending_verification");
  return count ?? 0;
}

export type StatementEntry = {
  id: number;
  entry_date: string;
  entry_type: LedgerEntryType;
  description: string;
  amount_centavos: number;
  balance_centavos: number;
  order_id: string | null;
  order_no: string | null;
  payment_id: string | null;
  receipt_no: string | null;
  reverses_entry_id: number | null;
  reversed: boolean;
};

export type Statement = {
  partner_id: string;
  store_name: string;
  owner_name: string;
  address: string | null;
  barangay: string | null;
  mobile: string | null;
  from: string;
  to: string;
  opening_centavos: number;
  charges_centavos: number;
  credits_centavos: number;
  closing_centavos: number;
  pending_gcash_centavos: number;
  entries: StatementEntry[];
  generated_at: string;
};

/** Statement of account, computed in Postgres from the ledger (admin: any store; partner: own). */
export async function getStatement(partnerId: string, from: string, to: string): Promise<Statement | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_statement", { p_partner_id: partnerId, p_from: from, p_to: to });
  if (error || !data) return null;
  const s = data as Statement;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    ...s,
    opening_centavos: n(s.opening_centavos),
    charges_centavos: n(s.charges_centavos),
    credits_centavos: n(s.credits_centavos),
    closing_centavos: n(s.closing_centavos),
    pending_gcash_centavos: n(s.pending_gcash_centavos),
    entries: s.entries.map((e) => ({ ...e, amount_centavos: n(e.amount_centavos), balance_centavos: n(e.balance_centavos) })),
  };
}

/** Balance + GCash still waiting for check, for one store. */
export async function getBalanceSummary(partnerId: string): Promise<{ balance: number; pendingGcash: number }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_partner_balances", { p_partner_id: partnerId });
  const row = (data as { balance_centavos: number; pending_gcash_centavos: number }[] | null)?.[0];
  return { balance: Number(row?.balance_centavos ?? 0), pendingGcash: Number(row?.pending_gcash_centavos ?? 0) };
}
