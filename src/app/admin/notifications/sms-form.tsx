"use client";

import { useActionState } from "react";
import { setSmsEnabledAction } from "@/lib/notifications/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Checkbox, SubmitButton } from "@/components/ui";

export function SmsForm({ enabled }: { enabled: boolean }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(setSmsEnabledAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-3">
      <Checkbox
        label="Also send store notifications by SMS"
        name="sms_enabled"
        defaultChecked={enabled}
        hint="Test mode for now: messages are written to the server log only (no SMS company connected yet)."
      />
      <SubmitButton variant="secondary" pendingText="Saving…">
        Save
      </SubmitButton>
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
    </ActionForm>
  );
}
