"use client";

import { useActionState } from "react";
import { saveInactiveDaysAction } from "@/lib/reports/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, SubmitButton } from "@/components/ui";

export function InactiveDaysForm({ days }: { days: number }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveInactiveDaysAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-3">
      <Field
        label="Show stores with no order for (days)"
        name="inactive_partner_days"
        type="number"
        inputMode="numeric"
        min={1}
        max={365}
        defaultValue={days}
        required
      />
      <SubmitButton variant="secondary" pendingText="Saving…">
        Save
      </SubmitButton>
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
    </ActionForm>
  );
}
