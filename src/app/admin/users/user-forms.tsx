"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, Select, SubmitButton } from "@/components/ui";
import { createUserAction, resetPinAction, setUserActiveAction } from "./actions";

export function CreateUserForm() {
  // Keep typed values on error; start a blank form after a successful create.
  const [state, formAction, pending] = useActionState<FormState & { round?: number }, FormData>(async (prev, fd) => {
    const result = await createUserAction(prev, fd);
    return { ...result, round: (prev.round ?? 0) + (result.success ? 1 : 0) };
  }, {});
  return (
    <ActionForm
      key={state.round ?? 0}
      action={formAction}
      pending={pending}
      className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
    >
      <Select label="Type of account" name="role" defaultValue="partner" required>
        <option value="partner">Partner (store owner)</option>
        <option value="staff">Staff (rider / collector)</option>
        <option value="admin">Admin</option>
      </Select>
      <Field label="Full name" name="full_name" autoComplete="off" required />
      <Field label="Mobile number" name="mobile" type="tel" inputMode="tel" placeholder="0917 123 4567" required />
      <Field
        label="First PIN"
        name="pin"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        placeholder="6 numbers"
        hint="Tell the person this PIN. They can change it after logging in."
        required
      />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Creating…">Create account</SubmitButton>
    </ActionForm>
  );
}

export function UserActions({ userId, isActive }: { userId: string; isActive: boolean }) {
  const [showReset, setShowReset] = useState(false);
  const [resetState, resetAction] = useActionState<FormState, FormData>(resetPinAction, {});
  const [activeState, activeAction] = useActionState<FormState, FormData>(setUserActiveAction, {});

  return (
    <div className="mt-4 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowReset((v) => !v)}
          className="min-h-12 rounded-xl bg-white px-3 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50"
        >
          {showReset ? "Cancel" : "Reset PIN"}
        </button>
        <form action={activeAction}>
          <input type="hidden" name="user_id" value={userId} />
          <input type="hidden" name="active" value={isActive ? "false" : "true"} />
          <SubmitButton variant={isActive ? "danger" : "secondary"} pendingText="Saving…">
            {isActive ? "Deactivate" : "Activate"}
          </SubmitButton>
        </form>
      </div>
      {showReset ? (
        <form action={resetAction} className="space-y-3">
          <input type="hidden" name="user_id" value={userId} />
          <Field label="New PIN" name="pin" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6 numbers" required />
          <SubmitButton pendingText="Saving…">Save new PIN</SubmitButton>
        </form>
      ) : null}
      <Alert kind="error">{resetState.error ?? activeState.error}</Alert>
      <Alert kind="success">{resetState.success ?? activeState.success}</Alert>
    </div>
  );
}
