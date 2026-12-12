import { PageTitle } from "@/components/app-shell";
import { ProductForm } from "../product-form";

export const metadata = { title: "Add product · LOFROST" };

export default function NewProductPage() {
  return (
    <>
      <PageTitle>Add product</PageTitle>
      <ProductForm
        mode="create"
        product={{
          id: crypto.randomUUID(),
          name: "",
          category: "premix",
          unit: "",
          selling_price: "",
          cost_price: "",
          photo_path: null,
          photo_url: null,
          is_active: true,
          low_stock_threshold: 0,
          tracks_batches: true,
        }}
      />
    </>
  );
}
