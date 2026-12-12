"use client";

import { useActionState } from "react";
import { assignRiderAction, orderStepAction, updateOrderItemsAction } from "@/lib/orders/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, Select, SubmitButton } from "@/components/ui";
import { formatPeso } from "@/lib/money";

/** One big button for the next step (Confirm / Packed / Out for delivery). */
export function StepButton({
  orderId,
  step,
  label,
  pendingText,
  idempotencyKey,
  disabled = false,
  hint,
}: {
  orderId: string;
  step: "confirm" | "pack" | "dispatch";
  label: string;
  pendingText: string;
  idempotencyKey: string;
  disabled?: boolean;
  hint?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(orderStepAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-2">
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <SubmitButton pendingText={pendingText} disabled={disabled} className="min-h-14 text-lg">
        {label}
      </SubmitButton>
      {hint ? <p className="text-sm text-slate-500">{hint}</p> : null}
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
    </ActionForm>
  );
}

export function AssignRiderForm({
  orderId,
  riders,
  riderId,
  deliveryDate,
  today,
  idempotencyKey,
}: {
  orderId: string;
  riders: { id: string; full_name: string }[];
  riderId: string | null;
  deliveryDate: string | null;
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(assignRiderAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-3">
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <Select label="Rider" name="rider_id" defaultValue={riderId ?? ""} required>
        <option value="" disabled>
          Choose a rider
        </option>
        {riders.map((r) => (
          <option key={r.id} value={r.id}>
            {r.full_name}
          </option>
        ))}
      </Select>
      <Field label="Delivery date" name="delivery_date" type="date" min={today} defaultValue={deliveryDate ?? today} required />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton variant="secondary" pendingText="Saving…">
        {riderId ? "Change rider / date" : "Assign rider"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Change quantities or remove lines (0) while Pending or Confirmed. Prices stay as ordered. */
export function EditItemsForm({
  orderId,
  items,
  idempotencyKey,
}: {
  orderId: string;
  items: { id: string; product_name: string; unit: string; qty: number; unit_price_centavos: number }[];
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(updateOrderItemsAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-3">
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {items.map((i) => (
        <div key={i.id} className="flex items-center justify-between gap-3">
          <input type="hidden" name="item_id" value={i.id} />
          <div className="min-w-0">
            <p className="text-base font-medium">{i.product_name}</p>
            <p className="text-sm text-slate-500">
              {formatPeso(i.unit_price_centavos)} / {i.unit}
            </p>
          </div>
          <input
            name="qty"
            type="number"
            inputMode="numeric"
            min={0}
            max={9999}
            defaultValue={i.qty}
            required
            aria-label={`Quantity of ${i.product_name}`}
            className="h-12 w-20 shrink-0 rounded-xl border border-slate-300 text-center text-lg outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
          />
        </div>
      ))}
      <p className="text-sm text-slate-500">Set to 0 to remove an item.</p>
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton variant="secondary" pendingText="Saving…">
        Save quantities
      </SubmitButton>
    </ActionForm>
  );
}
