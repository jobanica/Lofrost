import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { productPhotoUrl } from "@/lib/storage";
import { centavosToInput } from "@/lib/money";
import type { ProductCategory } from "@/lib/labels";
import { ProductForm } from "../product-form";

export const metadata = { title: "Edit product · LOFROST" };

export default async function EditProductPage(props: PageProps<"/admin/products/[id]">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const [{ data: p }, { data: cost }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, category, unit, selling_price_centavos, photo_path, is_active, low_stock_threshold, tracks_batches")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("product_costs").select("cost_price_centavos").eq("product_id", id).maybeSingle(),
  ]);
  if (!p) notFound();

  return (
    <>
      <PageTitle>Edit {p.name}</PageTitle>
      <ProductForm
        mode="edit"
        product={{
          id: p.id,
          name: p.name,
          category: p.category as ProductCategory,
          unit: p.unit,
          selling_price: centavosToInput(p.selling_price_centavos),
          cost_price: cost ? centavosToInput(cost.cost_price_centavos) : "",
          photo_path: p.photo_path,
          photo_url: productPhotoUrl(p.photo_path),
          is_active: p.is_active,
          low_stock_threshold: p.low_stock_threshold,
          tracks_batches: p.tracks_batches,
        }}
      />
    </>
  );
}
