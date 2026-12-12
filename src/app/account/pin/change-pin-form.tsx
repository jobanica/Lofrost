"use client";

import { useActionState } from "react";
import { changePinAction, type FormState } from "@/lib/auth/actions";
import { Alert, Field, SubmitButton } from "@/components/ui";

const pinInput = {
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]{6}",
  maxLength: 6,
  required: true,
} as const;

export function ChangePinForm() {
  const [state, formAction] = useActionState<FormState, FormData>(changePinAction, {});
  return (
    <form action={formAction} className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <Field label="Current PIN" name="current_pin" autoComplete="current-password" {...pinInput} />
      <Field label="New PIN" name="new_pin" autoComplete="new-password" {...pinInput} />
      <Field label="Type the new PIN again" name="confirm_pin" autoComplete="new-password" {...pinInput} />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">Change PIN</SubmitButton>
    </form>
  );
}
