"use client";

import { useActionState } from "react";
import { assignCollectorAction, generateTodayAction } from "@/lib/collections/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, SubmitButton } from "@/components/ui";

export function GenerateTodayButton() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(generateTodayAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="space-y-2">
      <SubmitButton variant="secondary" pendingText="Checking…">
        Update today&apos;s list now
      </SubmitButton>
      <p className="text-sm text-slate-500">The list is made every morning at 6:00 AM. Use this after adding a store or a delivery.</p>
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
    </ActionForm>
  );
}

export function AssignCollectorForm({ taskId, staff }: { taskId: string; staff: { id: string; full_name: string }[] }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(assignCollectorAction, {});
  return (
    <ActionForm action={formAction} pending={pending} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="task_id" value={taskId} />
      <select name="collector_id" defaultValue="" required aria-label="Collector" className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base">
        <option value="" disabled>
          Choose a collector
        </option>
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.full_name}
          </option>
        ))}
      </select>
      <SubmitButton fullWidth={false} pendingText="Saving…">
        Assign
      </SubmitButton>
      <div className="w-full">
        <Alert kind="error">{state.error}</Alert>
      </div>
    </ActionForm>
  );
}
