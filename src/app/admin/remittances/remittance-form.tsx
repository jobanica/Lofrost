"use client";

import { useActionState, useState } from "react";
import { recordRemittanceAction } from "@/lib/collections/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, MoneyField, SubmitButton, Textarea } from "@/components/ui";
import { centavosToInput, formatPeso, parsePesoToCentavos } from "@/lib/money";

/** Admin counts the cash handed over; shows short / over before saving. */
export function RemittanceForm({ staffId, expected, idempotencyKey }: { staffId: string; expected: number; idempotencyKey: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(recordRemittanceAction, {});
  const [counted, setCounted] = useState(centavosToInput(expected));
  const value = parsePesoToCentavos(counted);
  const diff = value === null ? null : value - expected;

  return (
    <ActionForm action={formAction} pending={pending} className="mt-3 space-y-3">
      <input type="hidden" name="staff_id" value={staffId} />
      <input type="hidden" name="expected_centavos" value={expected} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <MoneyField label="Cash you counted" name="remitted_centavos" value={counted} onChange={(e) => setCounted(e.target.value)} required />
      {diff !== null ? (
        <p
          data-testid="remit-difference"
          className={`rounded-xl px-4 py-3 text-base font-semibold ${
            diff < 0 ? "bg-red-50 text-red-800" : diff > 0 ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-800"
          }`}
        >
          {diff < 0 ? `Short ${formatPeso(-diff)}` : diff > 0 ? `Over ${formatPeso(diff)}` : "Exact amount"}
        </p>
      ) : null}
      <Textarea label="Note (optional)" name="notes" maxLength={500} rows={2} />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Saving…">Save — cash received</SubmitButton>
    </ActionForm>
  );
}
