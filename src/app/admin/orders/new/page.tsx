import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Card } from "@/components/bits";
import { Select } from "@/components/ui";
import { OrderBuilder } from "@/components/order/order-builder";
import { createClient } from "@/lib/supabase/server";
import { getCatalog } from "@/lib/orders/data";
import { cartStorageKey } from "@/lib/cart";

export const metadata = { title: "Encode order · LOFROST" };

/** Fallback: admin places an order on behalf of a partner (e.g. they called or texted). */
export default async function EncodeOrderPage({ searchParams }: PageProps<"/admin/orders/new">) {
  const { partner: partnerParam } = await searchParams;
  const supabase = await createClient();
  const { data: partners } = await supabase
    .from("partners")
    .select("id, store_name, barangay")
    .eq("status", "active")
    .order("store_name");
  const list = (partners ?? []) as { id: string; store_name: string; barangay: string | null }[];
  const partner = list.find((p) => p.id === partnerParam) ?? null;
  const catalog = partner ? await getCatalog(partner.id) : null;

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← All orders
      </Link>
      <PageTitle subtitle="For a partner who called or texted their order">Encode an order</PageTitle>

      {partner ? (
        <Card className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">Ordering for</p>
            <p className="text-lg font-semibold">{partner.store_name}</p>
          </div>
          <Link href="/admin/orders/new" className="min-h-11 content-center text-base font-medium text-brand-700 underline">
            Change
          </Link>
        </Card>
      ) : (
        // A plain GET form: choosing a store reloads the page with that store's prices.
        <form method="get" className="mb-5 space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <Select label="Store" name="partner" required defaultValue="">
            <option value="" disabled>
              Choose a store
            </option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.store_name}
                {p.barangay ? ` — ${p.barangay}` : ""}
              </option>
            ))}
          </Select>
          <p className="text-sm text-slate-500">Only active stores can order.</p>
          <button type="submit" className="min-h-12 w-full rounded-xl bg-brand-600 px-4 text-base font-semibold text-white active:bg-brand-700">
            Next
          </button>
        </form>
      )}

      {partner && catalog ? (
        <>
          {catalog.error ? <p className="mb-4 text-red-700">{catalog.error}</p> : null}
          <OrderBuilder
            key={partner.id}
            catalog={catalog.items}
            partnerId={partner.id}
            storeName={partner.store_name}
            storageKey={cartStorageKey("admin", partner.id)}
          />
        </>
      ) : null}
    </>
  );
}
