"use client";

import { useActionState, useState } from "react";
import { rejectGcashAction, verifyGcashAction } from "@/lib/payments/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, SubmitButton, Textarea } from "@/components/ui";

/** "The money is in GCash" → verified (balance goes down), or "Reject" with a reason. */
export function CheckGcashForms({
  paymentId,
  verifyKey,
  rejectKey,
  amountText,
}: {
  paymentId: string;
  verifyKey: string;
  rejectKey: string;
  amountText: string;
}) {
  const [verifyState, verifyAction, verifying] = useActionState<FormState, FormData>(verifyGcashAction, {});
  const [rejectState, rejectAction, rejecting] = useActionState<FormState, FormData>(rejectGcashAction, {});
  const [showReject, setShowReject] = useState(false);

  return (
    <div className="space-y-4">
      <ActionForm action={verifyAction} pending={verifying} className="space-y-2">
        <input type="hidden" name="payment_id" value={paymentId} />
        <input type="hidden" name="idempotency_key" value={verifyKey} />
        <SubmitButton pendingText="Saving…" disabled={rejecting} className="min-h-14 bg-green-700 text-lg active:bg-green-800 disabled:bg-green-700/60">
          {`Money received (${amountText})`}
        </SubmitButton>
        <Alert kind="error">{verifyState.error}</Alert>
      </ActionForm>

      {showReject ? (
        <ActionForm action={rejectAction} pending={rejecting} className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-red-200">
          <input type="hidden" name="payment_id" value={paymentId} />
          <input type="hidden" name="idempotency_key" value={rejectKey} />
          <Textarea label="Why is it rejected? (the store will see this)" name="reason" required maxLength={300} placeholder="e.g. No payment with this reference no. in GCash" />
          <Alert kind="error">{rejectState.error}</Alert>
          <SubmitButton variant="danger" pendingText="Saving…" disabled={verifying}>
            Reject payment
          </SubmitButton>
          <button type="button" onClick={() => setShowReject(false)} className="min-h-12 w-full rounded-xl text-base font-medium text-slate-700">
            Back
          </button>
        </ActionForm>
      ) : (
        <button
          type="button"
          onClick={() => setShowReject(true)}
          className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-red-700 ring-1 ring-red-600 active:bg-red-50"
        >
          Not in GCash — reject
        </button>
      )}
    </div>
  );
}
