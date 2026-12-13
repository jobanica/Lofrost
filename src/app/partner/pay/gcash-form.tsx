"use client";

import { useActionState } from "react";
import { sendGcashAction } from "@/lib/payments/actions";
import type { FormState } from "@/lib/auth/actions";
import { PhotoInput } from "@/components/photo-input";
import { ActionForm, Alert, Field, MoneyField, SubmitButton } from "@/components/ui";

export function GcashForm({
  partnerId,
  suggestedAmount,
  idempotencyKey,
}: {
  partnerId: string;
  /** Pre-filled amount ("190.00"), or "" when nothing is owed. */
  suggestedAmount: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(sendGcashAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <MoneyField label="Amount you sent" name="amount_centavos" defaultValue={suggestedAmount} required />
      <Field
        label="GCash reference no."
        name="gcash_ref_no"
        inputMode="numeric"
        autoComplete="off"
        required
        maxLength={40}
        hint="The Ref No. on your GCash receipt."
      />
      <PhotoInput label="Screenshot of the GCash receipt" name="proof_photo_path" bucket="payment-proofs" folder={partnerId} addLabel="Add screenshot" />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Sending…" className="min-h-14 text-lg">
        Send payment
      </SubmitButton>
    </ActionForm>
  );
}
