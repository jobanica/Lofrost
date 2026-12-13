import { randomUUID } from "node:crypto";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { todayPH } from "@/lib/dates";
import { RecordPaymentForm, type StoreOption } from "./payment-form";

export const metadata = { title: "Record payment · LOFROST" };

export default async function NewPaymentPage({ searchParams }: PageProps<"/admin/payments/new">) {
  const { partner } = await searchParams;
  const supabase = await createClient();
  // Every store, also paused / pulled-out ones: they can still owe.
  const [{ data: partners }, { data: balances }] = await Promise.all([
    supabase.from("partners").select("id, store_name, status").order("store_name"),
    supabase.rpc("get_partner_balances"),
  ]);
  const byId = new Map(
    ((balances ?? []) as { partner_id: string; balance_centavos: number; pending_gcash_centavos: number }[]).map((b) => [b.partner_id, b]),
  );
  const stores: StoreOption[] = ((partners ?? []) as { id: string; store_name: string; status: string }[]).map((p) => ({
    ...p,
    balance: Number(byId.get(p.id)?.balance_centavos ?? 0),
    pendingGcash: Number(byId.get(p.id)?.pending_gcash_centavos ?? 0),
  }));
  const initial = typeof partner === "string" && stores.some((s) => s.id === partner) ? partner : "";

  return (
    <>
      <Link href="/admin/payments" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Payments
      </Link>
      <PageTitle subtitle="Cash or GCash received at the office">Record a payment</PageTitle>
      <RecordPaymentForm stores={stores} initialPartnerId={initial} today={todayPH()} idempotencyKey={randomUUID()} />
    </>
  );
}
