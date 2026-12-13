"use client";

import { useActionState, useState } from "react";
import { reverseEntryAction } from "@/lib/payments/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, SubmitButton, Textarea } from "@/components/ui";
import type { StatementPeriod } from "@/lib/statement";

/** Admin: cancel a wrong entry with an equal and opposite correction (the ledger is never edited). */
export function ReverseEntryForm({
  entryId,
  partnerId,
  amountText,
  period,
  idempotencyKey,
}: {
  entryId: number;
  partnerId: string;
  amountText: string;
  period: StatementPeriod;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(reverseEntryAction, {});
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 min-h-11 text-sm font-medium text-red-700 underline print:hidden">
        Correct this
      </button>
    );
  }
  return (
    <ActionForm action={formAction} pending={pending} className="mt-2 space-y-3 rounded-xl bg-red-50 p-3 ring-1 ring-red-200 print:hidden">
      <input type="hidden" name="entry_id" value={entryId} />
      <input type="hidden" name="partner_id" value={partnerId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <input type="hidden" name="period" value={period.period} />
      <input type="hidden" name="from" value={period.from} />
      <input type="hidden" name="to" value={period.to} />
      <p className="text-base text-red-900">
        This adds an opposite entry of {amountText} dated today, so this line no longer counts. It cannot be undone.
      </p>
      <Textarea label="Reason for the correction" name="reason" required maxLength={300} placeholder="e.g. Recorded for the wrong store" />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton variant="danger" pendingText="Saving…">
        Yes, correct it
      </SubmitButton>
      <button type="button" onClick={() => setOpen(false)} className="min-h-12 w-full rounded-xl text-base font-medium text-slate-700">
        No, keep it
      </button>
    </ActionForm>
  );
}
