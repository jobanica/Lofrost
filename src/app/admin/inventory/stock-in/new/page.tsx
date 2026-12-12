import { randomUUID } from "node:crypto";
import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { todayPH } from "@/lib/dates";
import { StockInForm, type StockInProduct } from "../../inventory-forms";

export const metadata = { title: "Stock in · LOFROST" };

export default async function NewStockInPage() {
  const supabase = await createClient();
  const [{ data: products }, { data: costs }] = await Promise.all([
    supabase.from("products").select("id, name, unit, tracks_batches, is_active").order("name"),
    supabase.from("product_costs").select("product_id, cost_price_centavos"),
  ]);
  const costById = new Map((costs ?? []).map((c) => [c.product_id as string, Number(c.cost_price_centavos)]));
  const list: StockInProduct[] = (products ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit,
    tracks_batches: p.tracks_batches,
    is_active: p.is_active,
    cost_centavos: costById.get(p.id) ?? null,
  }));

  return (
    <>
      <Link href="/admin/inventory" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Inventory
      </Link>
      <PageTitle subtitle="Record a delivery from a supplier">Stock in</PageTitle>
      <StockInForm products={list} today={todayPH()} idempotencyKey={randomUUID()} />
    </>
  );
}
