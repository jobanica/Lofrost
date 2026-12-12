"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Checkbox, Field, MoneyField, Select, SubmitButton } from "@/components/ui";
import { PhotoInput } from "@/components/photo-input";
import { keysOf, PRODUCT_CATEGORY, type ProductCategory } from "@/lib/labels";
import { saveProductAction } from "./actions";

export type ProductFormValues = {
  id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  selling_price: string; // pesos as typed, e.g. "380.00"
  cost_price: string;
  photo_path: string | null;
  photo_url: string | null;
  is_active: boolean;
  low_stock_threshold: number;
  tracks_batches: boolean;
};

export function ProductForm({ mode, product }: { mode: "create" | "edit"; product: ProductFormValues }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveProductAction, {});
  const [category, setCategory] = useState<ProductCategory>(product.category);

  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <input type="hidden" name="id" value={product.id} />
      <Field label="Product name" name="name" defaultValue={product.name} placeholder="e.g. Vanilla Premix 1kg" required />
      <Select label="Category" name="category" value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
        {keysOf(PRODUCT_CATEGORY).map((k) => (
          <option key={k} value={k}>
            {PRODUCT_CATEGORY[k]}
          </option>
        ))}
      </Select>
      <Field label="Sold per (unit)" name="unit" defaultValue={product.unit} placeholder="pack, box, pc, sleeve…" required />
      <div className="grid grid-cols-2 gap-3">
        <MoneyField label="Selling price" name="selling_price" defaultValue={product.selling_price} required />
        <MoneyField label="Cost price" name="cost_price" defaultValue={product.cost_price} hint="Only admins see this." required />
      </div>
      <Field
        label="Low-stock alert when stock is at or below"
        name="low_stock_threshold"
        type="number"
        inputMode="numeric"
        min={0}
        defaultValue={product.low_stock_threshold}
        required
      />
      <Checkbox
        key={category}
        label="Track batch no. and expiry date"
        name="tracks_batches"
        defaultChecked={mode === "edit" ? product.tracks_batches : category === "premix"}
        hint="Asked for when receiving stock. Usually on for premix powder."
      />
      <Checkbox label="Show to partners (active)" name="is_active" defaultChecked={product.is_active} />
      <PhotoInput
        label="Product photo"
        name="photo_path"
        bucket="product-photos"
        folder={product.id}
        initial={product.photo_path ? [{ path: product.photo_path, previewUrl: product.photo_url }] : []}
      />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Saving…">{mode === "create" ? "Add product" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
