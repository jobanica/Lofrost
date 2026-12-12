"use client";

import { useActionState, useState } from "react";
import { cancelOrderAction } from "@/lib/orders/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, SubmitButton, Textarea } from "@/components/ui";

/** Two taps to cancel (so it is not done by accident). Only rendered while the order is Pending. */
export function CancelOrderForm({
  orderId,
  idempotencyKey,
  reasonRequired = false,
  warning,
}: {
  orderId: string;
  idempotencyKey: string;
  /** Admin cancelling after the order was confirmed must say why. */
  reasonRequired?: boolean;
  warning?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(cancelOrderAction, {});

  if (state.success) return <Alert kind="success">{state.success}</Alert>;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-red-700 ring-1 ring-red-600 active:bg-red-50"
      >
        Cancel this order
      </button>
    );
  }

  return (
    <ActionForm action={formAction} pending={pending} className="space-y-3 rounded-2xl bg-red-50 p-4 ring-1 ring-red-200">
      <p className="text-base font-semibold text-red-900">Cancel this order?</p>
      <input type="hidden" name="order_id" value={orderId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      {warning ? <p className="text-base text-red-900">{warning}</p> : null}
      <Textarea label={reasonRequired ? "Reason" : "Reason (optional)"} name="reason" rows={2} maxLength={500} required={reasonRequired} />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton variant="danger" pendingText="Cancelling…">
        Yes, cancel order
      </SubmitButton>
      <button
        type="button"
        onClick={() => setOpen(false)}
        disabled={pending}
        className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 disabled:opacity-60"
      >
        No, keep this order
      </button>
    </ActionForm>
  );
}
