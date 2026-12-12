"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, MoneyField, Select, SubmitButton } from "@/components/ui";
import { removeSpecialPriceAction, saveSpecialPriceAction } from "../actions";

type ProductOption = { id: string; label: string; normalPrice: string; isActive: boolean };

export function SpecialPrices({
  partnerId,
  products,
  prices,
}: {
  partnerId: string;
  products: ProductOption[];
  prices: { productId: string; price: string }[];
}) {
  const [saveState, saveAction, savePending] = useActionState<FormState, FormData>(saveSpecialPriceAction, {});
  const [removeState, removeAction] = useActionState<FormState, FormData>(removeSpecialPriceAction, {});
  const byId = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      {prices.length === 0 ? (
        <p className="text-base text-slate-600">This partner pays the normal price for everything.</p>
      ) : (
        <ul className="space-y-2">
          {prices.map((p) => {
            const product = byId.get(p.productId);
            return (
              <li key={p.productId} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <div>
                  <p className="text-base font-semibold">{product?.label}</p>
                  <p className="text-base">
                    <span className="font-semibold text-brand-700">{p.price}</span>{" "}
                    <span className="text-sm text-slate-500 line-through">{product?.normalPrice}</span>
                  </p>
                </div>
                <form action={removeAction}>
                  <input type="hidden" name="partner_id" value={partnerId} />
                  <input type="hidden" name="product_id" value={p.productId} />
                  <SubmitButton variant="danger" pendingText="…" fullWidth={false}>
                    Remove
                  </SubmitButton>
                </form>
              </li>
            );
          })}
        </ul>
      )}
      <Alert kind="error">{removeState.error}</Alert>
      <Alert kind="success">{removeState.success}</Alert>

      <ActionForm action={saveAction} pending={savePending} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p className="text-base font-semibold">Add or change a special price</p>
        <input type="hidden" name="partner_id" value={partnerId} />
        <Select label="Product" name="product_id" defaultValue="" required>
          <option value="">Choose a product</option>
          {products
            .filter((p) => p.isActive)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — normal {p.normalPrice}
              </option>
            ))}
        </Select>
        <MoneyField label="Special price" name="price" required />
        <Alert kind="error">{saveState.error}</Alert>
        <Alert kind="success">{saveState.success}</Alert>
        <SubmitButton pendingText="Saving…">Save special price</SubmitButton>
      </ActionForm>
    </div>
  );
}
