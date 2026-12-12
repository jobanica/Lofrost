import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Empty, LinkButton, Section } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { productPhotoUrl } from "@/lib/storage";
import { formatPeso } from "@/lib/money";
import { keysOf, PRODUCT_CATEGORY, type ProductCategory } from "@/lib/labels";
import { ActiveToggle } from "./active-toggle";

export const metadata = { title: "Products · LOFROST" };

type Row = {
  id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  selling_price_centavos: number;
  photo_path: string | null;
  is_active: boolean;
};

export default async function ProductsPage() {
  const supabase = await createClient();
  const [{ data, error }, { data: costs }] = await Promise.all([
    supabase.from("products").select("id, name, category, unit, selling_price_centavos, photo_path, is_active").order("name"),
    supabase.from("product_costs").select("product_id, cost_price_centavos"),
  ]);
  const products = (data ?? []) as Row[];
  const costById = new Map((costs ?? []).map((c) => [c.product_id as string, c.cost_price_centavos as number]));

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle>Products</PageTitle>
        <LinkButton href="/admin/products/new">+ Add</LinkButton>
      </div>
      {error ? <p className="text-red-700">Could not load products.</p> : null}
      {products.length === 0 && !error ? <Empty>No products yet.</Empty> : null}

      {keysOf(PRODUCT_CATEGORY).map((category) => {
        const items = products.filter((p) => p.category === category);
        if (items.length === 0) return null;
        return (
          <Section key={category} title={PRODUCT_CATEGORY[category]}>
            <ul className="space-y-3">
              {items.map((p) => {
                const cost = costById.get(p.id);
                const photo = productPhotoUrl(p.photo_path);
                return (
                  <li key={p.id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${p.is_active ? "" : "opacity-70"}`}>
                    <Link href={`/admin/products/${p.id}`} className="flex gap-3">
                      {photo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- Supabase public URL
                        <img src={photo} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-400">
                          No photo
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-lg font-semibold">{p.name}</p>
                          {p.is_active ? null : <Badge tone="gray">Hidden</Badge>}
                        </div>
                        <p className="text-base">
                          <span className="font-semibold">{formatPeso(p.selling_price_centavos)}</span>
                          <span className="text-slate-500"> / {p.unit}</span>
                        </p>
                        <p className="text-sm text-slate-500">
                          Cost {cost !== undefined ? formatPeso(cost) : "—"}
                          {cost !== undefined ? ` · Profit ${formatPeso(p.selling_price_centavos - cost)}` : ""}
                        </p>
                      </div>
                    </Link>
                    <div className="mt-3">
                      <ActiveToggle id={p.id} isActive={p.is_active} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
