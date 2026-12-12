"use client";

import { useActionState } from "react";
import { loginAction, type FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, SubmitButton } from "@/components/ui";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(loginAction, {});

  return (
    <ActionForm action={formAction} pending={pending} className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <Field
        label="Mobile number"
        name="mobile"
        type="tel"
        inputMode="tel"
        autoComplete="username"
        placeholder="0917 123 4567"
        required
      />
      <Field
        label="PIN"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        pattern="[0-9]{6}"
        maxLength={6}
        placeholder="6 numbers"
        required
      />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
    </ActionForm>
  );
}
